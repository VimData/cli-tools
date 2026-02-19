# Technical Details

## Architecture Overview

The Chirp CLI tool is designed as a modular Node.js application that orchestrates the process of downloading, converting, and transcribing audio files using Google Cloud's Chirp3 model.

### Core Modules

1.  **CLI Entry Point (`src/cli.ts`)**:
    -   Uses `commander` for argument parsing.
    -   Handles interactive mode prompts using `inquirer`.
    -   Orchestrates the main workflow: Download -> Convert -> Transcribe -> Output.
    -   Manages UI feedback (spinners, banners) via `stderr` while keeping `stdout` clean for JSON data.

2.  **Downloader Service (`src/services/downloader.ts`)**:
    -   Supports downloading files from HTTP/HTTPS URLs using `axios`.
    -   Supports Google Cloud Storage (`gs://`) URLs using `@google-cloud/storage`.
    -   Manages temporary file storage and cleanup.

3.  **Uploader Service (`src/services/uploader.ts`)**:
    -   Handles uploading local files to Google Cloud Storage.
    -   Return `gs://` URIs for downstream processing.
    -   Essential for the `record` command and long audio staging.

4.  **Recorder Service (`src/services/recorder.ts`)**:
    -   Wraps `ffmpeg` to capture audio from the default system microphone.
    -   Saves directly to a local file for subsequent upload.

5.  **Converter Service (`src/services/converter.ts`)**:
    -   Uses `fluent-ffmpeg` to standardize audio.
    -   **Forces 16kHz Mono WAV** format for all inputs to ensure optimal performance with Google Cloud STT Chirp models.
    -   Handles any input format supported by ffmpeg.

6.  **STT Client (`src/services/stt-client.ts`)**:
    -   Wraps the Google Cloud Speech-to-Text V2 client.
    -   Handles Project ID auto-detection.
    -   Selects the appropriate API endpoint (Regional vs Global) based on the model requirements (Chirp3 requires regional endpoints like `us-central1`).
    -   **Hybrid Mode**: Automatically uses `BatchRecognize` for long files (> 1 min) and `Recognize` for short ones.
    -   **In-Memory Retrieval**: Fetches Batch results directly from GCS to memory, avoiding local file clutter.

7.  **Logger (`src/logger.ts`)**:
    -   Centralized logging configuration using `winston`.
    -   Writes logs to both console (formatted) and file (JSON).

## System Workflow

```mermaid
graph TD
    User[User] -->|chirp-cli record| Rec[RecorderService]
    Rec -->|Local Audio| Up[UploaderService]
    Up -->|gs:// URI| Router{Duration Check}
    
    User -->|chirp-cli --url| Router
    
    Router -->|Short < 1m| Sync[Sync Recognize API]
    Router -->|Long > 1m| Batch[Batch Recognize API]
    
    Batch -->|Poll| GCS[Google Cloud Storage]
    GCS -->|Fetch JSON| Output[JSON Output]
    Sync --> Output
```

## Service Architecture

The following diagram details the core services in the system and their specific capabilities.

```mermaid
classDiagram
    direction TB
    
    class CLI {
        +processTranscription()
        +recordAction()
        -showBanner()
    }

    class RecorderService {
        +recordAudio(outputPath, duration)
        -spawns ffmpeg
    }

    class ConverterService {
        +convertToCompliantWav(inputPath)
        -Enforces 16kHz Mono
        -Enforces pcm_s16le
    }

    class DownloaderService {
        +downloadFile(url)
        +cleanupFile(path)
        -downloadFromHttp()
        -downloadFromGCS()
        -downloadFromLocal()
    }

    class UploaderService {
        +uploadFile(localPath, bucket)
        -Returns gs:// URI
    }

    class SttClient {
        +transcribe(file, config)
        +batchRecognize(gsUri, bucket, config)
        +readGcsJson(gsUri)
        -Autodetect Project ID
        -Wait/Poll Operations
    }

    CLI --> RecorderService : Uses for 'record'
    CLI --> DownloaderService : Uses for '--url'
    CLI --> ConverterService : Standardizes Audio
    CLI --> UploaderService : Staging to GCS
    CLI --> SttClient : Transcribes
```

## Key Implementation Details

-   **Project ID Detection**: The `SttClient` automatically attempts to fetch the Google Cloud Project ID from the environment if not explicitly provided.
-   **Chirp3 Regional Requirement**: The Chirp model is not available on the global endpoint. The client dynamically configures the `apiEndpoint` to a regional one (e.g., `us-central1-speech.googleapis.com`) to ensure compatibility.
-   **Usage of `stderr` vs `stdout`**: All interactive elements (spinners, logs) go to `stderr`. Only the final JSON result goes to `stdout`.
    -   *Rationale*: This allows users to pipe the output to other tools (e.g., `jq`) without pollution from progress bars.

## Design Decisions

### 1. Hybrid Sync/Batch Architecture
We chose to implement a hybrid approach where files < 1 minute use the synchronous API, and files > 1 minute use the Batch API.
-   **Reasoning**: The Synchronous API is faster for short commands (interactive feel), but it strictly rejects local files > 60s. The Batch API is robust but slower (async polling).
-   **Impact**: Users get the best of both worlds—speed for short tests, capability for long meetings.

### 2. Explicit `record` Command
We separated `chirp-cli record` from the main command.
-   **Reasoning**: Recording introduces unique dependencies (`ffmpeg`, mic permissions) and arguments (`--duration`) that don't apply to general transcription.
-   **Impact**: Cleaner CLI help output and less confusion about required flags.

### 3. In-Memory Result Fetching
Batch API results are written to GCS. We fetch them directly into memory instead of downloading to a temp file.
-   **Reasoning**: Reduces disk I/O and prevents "orphan" JSON files from cluttering the workspace if the CLI crashes before cleanup.

## Dependencies

-   `@google-cloud/speech` & `@google-cloud/storage`: Google Cloud interactions.
-   `fluent-ffmpeg`: Audio processing (requires `ffmpeg` binary).
-   `commander`: CLI framework.
-   `inquirer`: Interactive prompts.
-   `ora` & `chalk` & `figlet`: UI enhancements.
-   `winston`: Logging.


## Detailed Recording Flow (5-minute Example)

Below is the detailed flow when a user runs `chirp-cli record --duration 300` (5 minutes). This triggers the batch processing path due to the audio length exceeding 60 seconds.

```mermaid
sequenceDiagram
    autonumber
    participant User
    participant CLI as CLI (Main)
    participant Rec as RecorderService
    participant Conv as ConverterService
    participant Up as UploaderService
    participant STT as SttClient
    participant GCS as Google Cloud Storage

    User->>CLI: chirp-cli record --duration 300 --bucket my-bucket
    activate CLI
    
    CLI->>Rec: recordAudio("temp.m4a", 300)
    activate Rec
    Rec->>User: Spawns ffmpeg (recording...)
    
    note right of Rec: Recording for 300 seconds...
    Rec-->>CLI: Returns path to "temp.m4a"
    deactivate Rec

    CLI->>Conv: convertToCompliantWav("temp.m4a")
    activate Conv
    Conv-->>CLI: Returns "temp_16k.wav"
    deactivate Conv

    CLI->>Up: uploadFile("temp_16k.wav", "my-bucket")
    activate Up
    Up->>GCS: Uploads file
    activate GCS
    GCS-->>Up: Returns gs://my-bucket/recordings/temp_16k.wav
    deactivate GCS
    Up-->>CLI: Returns gs:// URI
    deactivate Up

    CLI->>CLI: Check Duration (300s > 60s)
    CLI->>CLI: Select BATCH MODE

    CLI->>STT: batchRecognize(gs://URI, bucket, model='chirp')
    activate STT
    STT->>STT: Construct Request (Dynamic Batch)
    STT->>GCS: Submit Job (Output: gs://bucket/transcripts/...)
    activate GCS
    GCS-->>STT: Job ID
    deactivate GCS
    STT->>STT: Poll Operation...

    loop Polling
        STT->>GCS: Check Operation Status
        activate GCS
        GCS-->>STT: Status
        deactivate GCS
    end

    STT-->>CLI: Operation Completed
    deactivate STT
    
    CLI->>STT: readGcsJson(outputUri)
    activate STT
    STT->>GCS: Download JSON Result
    activate GCS
    GCS-->>STT: Returns JSON Content
    deactivate GCS
    STT-->>CLI: Returns Parsed Transcript
    deactivate STT

    CLI->>User: Displays JSON Output (Transcript + Metadata)
    CLI->>Rec: Cleanup "temp.m4a"
    CLI->>Conv: Cleanup "temp_16k.wav"
    deactivate CLI
```

## Audio Format Lifecycle

The following diagram illustrates how the audio format changes throughout the pipeline, ensuring compatibility with Google Cloud's requirements.

```mermaid
graph LR
    Input[Microphone Input] -->|ffmpeg record| Alloc[Allocated File<br/>(.m4a, AAC, 128k)]
    Alloc -->|ConverterService<br/>ffmpeg| Wav[Standardized Audio<br/>(.wav, 16kHz, Mono, pcm_s16le)]
    Wav -->|UploaderService| GCS[Google Cloud Storage<br/>(gs://bucket/file.wav)]
    GCS -->|Speech-to-Text API<br/>(Reads LINEAR16)| STT[Transcription Engine]
    STT -->|JSON Response| Output[JSON Transcript]

    style Wav fill:#d4edda,stroke:#28a745,stroke-width:2px
    style STT fill:#cce5ff,stroke:#004085,stroke-width:2px
```
