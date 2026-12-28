# Development Log

## Android background voice service recovery

Date: 2026-12-28

### Implemented
- Persist an explicit user opt-in flag when background voice listening is enabled.
- Return Android `START_STICKY` while the user-opted-in microphone foreground service is active, allowing Android to recreate the service after process reclamation.
- On service recreation, restore the visible foreground notification and on-device recognizer only when the persisted opt-in flag is still enabled.
- Do not clear a pending captured command during system-driven service recreation.
- Clear the opt-in flag when the user stops listening, swipes the app away, or speech recognition terminates because permissions, the offline recognizer, or repeated retries are unavailable.
- Do not auto-start microphone listening at device boot.

### Files changed
- `apps/mobile/modules/sabi-android-voice/android/src/main/java/expo/modules/sabiandroidvoice/SabiVoiceWakeService.kt`

### Validation and limitations
- Source changes committed to `feature/android-voice-service-recovery`.
- Android compilation, CI, and physical locked-screen tests have not yet been run for this change.
- This improves recovery after Android reclaims the app process; it does not guarantee uninterrupted listening. Android/OEM battery policies, microphone restrictions, speech-service availability, and user permission still apply.
- Physical-device validation must verify process kill/recreation, locked-screen command capture, offline inference, spoken reply, notification stop action, and explicit opt-out.

### Follow-up hardening
- Added missing Android receiver imports required by the service source.
- Fixed the native preference declaration formatting.
- Ensure one-shot mode clears the persisted listener opt-in before stopping, preventing an unwanted sticky restart.
- Ensure swiping the app away clears the opt-in before service teardown.
- CI run `52345010878` was triggered for the updated head; jobs were queued at the last check.

### Voice pipeline hardening follow-up
- Preserve speech that follows “Hey SABI AI” when Android returns the wake phrase and command in the same recognition transcript; do not discard a one-utterance command.
- Keep the foreground-service notification ongoing and its Stop listening action visible while the headless offline inference/TTS task is running.
- Do not cancel the microphone service notification when the headless task finishes; the voice service updates it and decides whether to resume continuous listening.
- Validation remains pending: Android CI build, typecheck, and physical device checks are required before claiming the locked-screen pipeline is complete.

### Voice capture and task-start failure fixes
- The wake phrase detector now passes the exact transcript that matched “Hey SABI AI” into command parsing, avoiding loss of trailing words when recognition alternatives differ.
- If Android refuses to start the React Native headless task, the native listener receives a completion signal so continuous mode can recover instead of remaining stuck in the captured-command state.
- The native pending command remains available for foreground recovery when background task startup fails.
- Automated build validation and physical-device tests are still pending; these changes are not yet certified as a working locked-screen release.
