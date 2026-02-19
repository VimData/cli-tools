# Audio Setup & Flow

This document explains how audio files are processed by the Chirp CLI tool.

## Audio Processing Pipeline

The following diagram illustrates the complete flow from input URL to final transcription.

```mermaid
graph TD
    User([User]) -->|Provide URL| CLI{"CLI Tool"}
    CLI -->|Parse Input| Downloader[Downloader Service]
    
    subgraph "Download Phase"
        Downloader -->|Check Protocol| Protocol{"Protocol?"}
        Protocol -- HTTP/HTTPS --> Axios[Axios Download]
        Protocol -- gs:// --> GCS[Google Cloud Storage SDK]
        Axios --> TempFile[("Temp File")]
        GCS --> TempFile
    end
    
    TempFile --> Converter[Converter Service]
    
    subgraph "Standardization Phase"
        Converter -->|Force 16kHz Mono| FFmpeg[FFmpeg Conversion]
        FFmpeg -->|Output .wav| ReadyFile[("Ready File")]
    end
    
    ReadyFile --> SttClient[STT Client]
    
    subgraph "Transcription Phase"
        SttClient -->|Auto-detect Project| ProjectID[Project ID]
        ProjectID -->|Configure Endpoint| Endpoint[Regional API - us-central1]
        Endpoint -->|Send Request| API[Google Cloud Chirp3 API]
        API -->|Return Transcript| Result[Transcription Result]
    end
    
    Result --> Output[JSON Output - stdout]
```

## Setup Requirements

### 1. FFmpeg
The tool relies on `ffmpeg` for audio conversion. It must be installed on your system and available in your PATH.
-   **MacOS**: `brew install ffmpeg`
-   **Linux**: `sudo apt install ffmpeg`
-   **Windows**: Download and add to PATH.

### 2. Google Cloud Permissions
The tool requires credentials with access to:
-   **Speech-to-Text API** (specifically Chirp model access).
-   **Cloud Storage** (if downloading from `gs://` buckets).

Ensure you have authenticated using:
```bash
gcloud auth application-default login
```
or by setting the `GOOGLE_APPLICATION_CREDENTIALS` environment variable.

### 3. Supported Formats
-   **Native Support**: `.wav`, `.mp3` (passed directly to API if supported, or converted if needed by specific model requirements).
-   **Conversion Support**: `.m4a`, `.aac`, `.flac`, `.ogg`, and any other format supported by your local `ffmpeg` installation will be converted to `.wav` (Linear PCM) for optimal compatibility with the STT API.
