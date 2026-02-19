# Changelog & Decision Log

## [1.1.0] - 2026-02-16

### Added
-   **Record Command**: Added `chirp-cli record` to handle recording, uploading, and transcribing in a single workflow.
    -   *Why*: Users needed a streamlined way to test the API without manually recording and managing files.
-   **RecorderService**: New service using `ffmpeg` to capture system audio.
    -   *Why*: To decouple recording logic from the CLI and make it reusable.
-   **UploaderService**: New service to handle Google Cloud Storage uploads.
    -   *Why*: Centralized upload logic was needed for both the `record` command and the auto-batch switching for long local files.
-   **BatchRecognize Support**: Implemented `BatchRecognize` (V2 API) for long files.
    -   *Why*: Synchronous `Recognize` API has a 60-second limit for local files. Batch API allows up to 8 hours.
-   **Auto-Switching Logic**: CLI automatically detects audio duration.
    -   *Why*: To provide a seamless user experience where the user doesn't need to know which API to use based on file length.
-   **In-Memory Retrieval**: `SttClient` now fetches Batch results directly from GCS into memory.
    -   *Why*: To avoid checking downloaded JSON files into version control or cluttering the local filesystem.

### Changed
-   **CLI Structure**: Refactored `src/cli.ts` to use explicit commands (`record` vs default `transcribe`).
    -   *Why*: The global `--bucket` flag conflicted with the subcommand options, keying off a `commander` parsing issue. Explicit commands provide cleaner argument separation.
-   **Bin Wrapper**: Manually created `bin/chirp-cli` wrapper.
    -   *Why*: The `bin` entry in `package.json` pointed to a file that wasn't automatically executable/linkable in the local dev environment without `npm link`.
-   **Audio Standardization**: `ConverterService` now *forces* 16kHz Mono.
    -   *Why*: Google Chirp models perform significantly better with consistent sample rates and channel counts.

### Fixed
-   **GCS Permission Error**: Resolved `Access Denied` on GCS buckets.
    -   *Fix*: Added scripts to update Service Manager permissions and verified `Storage Object Admin` role.
