# Chirp CLI Tool

A Node.js CLI tool to transcribe audio files using Google Cloud's Chirp3 model.

## Features
- **URL Support**: Accepts generic URLs for audio files.
- **Auto-Conversion**: Automatically converts `.m4a` files to `.wav` using `ffmpeg` before transcription.
- **Chirp3 Integration**: Uses Google Cloud Speech-to-Text V2 API (Chirp) for high-quality transcription.
- **JSON Output**: Produces structured JSON output suitable for chaining with other tools.
- **Logging**: Comprehensive logging to console and files (`logs/combined.log`, `logs/error.log`).

## Prerequisites
- Node.js (v18+)
- `ffmpeg` installed on your system.
- Google Cloud Project with Speech-to-Text API enabled.
- Service Account Credentials (JSON) with access to the project.

## Installation

1.  Clone the repository.
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Build the project:
    ```bash
    npm run build
    ```

## Usage

### Environment Variables
Set your Google Cloud credentials:
```bash
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/your/service-account.json"
```

### Running the CLI
```bash
# Development
npx ts-node src/index.ts --url <audio_url> --project <gcp-project-id>

# Production (after build)
node dist/index.js --url <audio_url> --project <gcp-project-id>
```

### Options
- `-u, --url <url>`: (Required) URL of the audio file.
- `-p, --project <project>`: (Optional) Google Cloud Project ID.
- `-l, --location <location>`: (Optional) Google Cloud Location (default: `us-central1`).

## Output Format
The tool outputs JSON to stdout:
```json
{
  "url": "https://example.com/audio.m4a",
  "transcription": "The transcribed text...",
  "metadata": {
    "original_file": "audio.m4a",
    "converted": true
  }
}
```

## Logs
Logs are stored in the `logs/` directory.
- `logs/error.log`: Errors and exceptions.
- `logs/combined.log`: All logs (info, warn, error).
