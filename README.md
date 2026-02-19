# Chirp CLI Tool

A powerful, user-friendly Node.js CLI for transcribing audio files using Google Cloud's Chirp3 model.

## Features

-   **Wide Format Support**: Automatically converts inputs (like `.m4a`) to compatible formats using `ffmpeg`.
-   **Flexible Input**: Supports both standard URLs (`http://`) and Google Cloud Storage URIs (`gs://`).
-   **Model Selection**: Choose between different STT models (e.g., `chirp`, `chirp-2`, `long`) via the `--model` flag.
-   **Advanced Metadata**: Get word-level timestamps (`--timestamps`) and speaker diarization (`--diarization`) (Note: Diarization may require Batch API for some models).
-   **Smart Defaults**: Auto-detects your Google Cloud Project ID.
-   **Audio Standardization**: Automatically converts all inputs to optimal 16kHz Mono WAV.
-   **Modern UI**: Features spinners, colors, and interactive prompts.
-   **Pipeline Ready**: Outputs clean JSON to `stdout` for easy integration with other tools.
-   **Long Audio Support**: Automatically switches to Batch API for files > 1 minute (requires GCS bucket).

## Important Constraints

-   **Model Location**: The `chirp` model is currently primarily available in the `us-central1` region. Using other regions (like `asia-south1`) may result in "Model not found" errors.
-   **Batch API Permissions**: For long audio transcription (> 1 min), the Speech-to-Text Service Account must have `Storage Object Admin` permissions on your GCS bucket to write results.


## Documentation

-   [**Walkthrough**](walkthrough.md): Step-by-step guide to using the CLI.
-   [**Technical Details**](docs/technical_details.md): Architecture, modules, diagrams, and design decisions.
-   [**Audio Setup**](docs/audio_setup.md): Guide to audio formats and conversion.
-   [**Changelog**](docs/changelog.md): History of changes and rationale.

-   **[Action Items]**:
    - [x] Install dependencies: `npm install`
    - [x] Build the project: `npm run build`
    - [x] Link globally (optional): `npm link`
    - [ ] Ensure `ffmpeg` is installed.
    - [ ] Authenticate with Google Cloud: `gcloud auth application-default login`

## Quick Start

```bash
# Install dependencies
npm install

# Build
npm run build

# Run with specific model and timestamps
npm start -- --url "gs://your-bucket/audio.m4a" --model chirp-2 --timestamps

# Or if linked globally
chirp-cli --url "gs://your-bucket/audio.m4a" -m latest_long -t
# or explicitly
chirp-cli transcribe --url "gs://your-bucket/audio.m4a"

# Record and Transcribe (One Step)
chirp-cli record --bucket "your-bucket-name" --duration 30
```
```
