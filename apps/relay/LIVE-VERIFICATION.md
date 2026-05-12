# Live Verification Checklist

This checklist verifies the full Thai-to-English live caption path required by R011: browser microphone capture → relay → Gemini Live provider → operator captions → projector final captions.

## Prerequisites

1. Use the project-supported Node.js version from the repository environment. Confirm Node is available:

   ```bash
   node --version
   ```

2. Install dependencies in both applications:

   ```bash
   cd apps/relay && npm install
   cd ../web && npm install
   ```

3. Configure the Gemini API key for the relay. Use one of these options:

   - Create `apps/relay/.env` with:

     ```bash
     GEMINI_API_KEY=your-api-key
     ```

   - Or export it in the shell that starts the relay:

     ```bash
     export GEMINI_API_KEY=your-api-key
     ```

4. Confirm the relay and web ports are available before starting the apps:

   ```bash
   lsof -i :8080
   lsof -i :3000
   ```

   If either command reports an existing listener, stop that process or choose an appropriate alternate port before continuing.

5. Run the browser from `localhost`. AudioWorklet requires a secure context; `http://localhost:3000` satisfies this for local development.

## Start the relay

1. In a terminal, start the relay:

   ```bash
   cd apps/relay && npx tsx src/server.ts
   ```

2. Verify the relay prints:

   ```text
   [relay] listening on port 8080
   ```

3. Leave this terminal running for the full live verification run.

## Start the web app

1. In a second terminal, start the Next.js dev server:

   ```bash
   cd apps/web && npm run dev
   ```

2. Verify it starts successfully and serves `http://localhost:3000`.

3. Leave this terminal running for the full live verification run.

## Open the operator console

1. Open the operator console in a browser:

   ```text
   http://localhost:3000/operator
   ```

2. Verify the page loads and shows:

   - A device selector for microphone input.
   - A `Start Session` button.
   - Operator status/pipeline UI.

## Open the projector display

1. Open the projector display in a second browser window, tab, or projector-attached display:

   ```text
   http://localhost:3000/projector
   ```

2. Before any live session starts, verify the projector shows only the audience-safe fallback:

   ```text
   Translation temporarily unavailable
   ```

3. Verify the projector does not show raw errors, stack traces, or provider diagnostics.

## Prepare operator input

1. In the operator console, choose the intended microphone from the device selector.

2. Load a short test glossary entry, for example:

   ```text
   พระเจ้า | God
   ```

3. Verify the glossary parses without visible validation errors.

## Start the live session

1. Click `Start Session` in the operator console.

2. Grant microphone permission if the browser asks.

3. Verify the pipeline monitor transitions through the expected active states:

   - Microphone stage becomes active/green.
   - Relay stage becomes active/green.
   - Provider stage becomes active/green.

4. In the relay terminal, watch for expected `[relay]` and `[session]` diagnostic logs. Warnings or errors should be investigated before continuing.

## Verify live translation

1. Speak a short Thai phrase into the selected microphone, or play a short Thai audio clip near the microphone.

2. Verify English captions appear in the operator caption display.

3. Confirm the operator flow shows interim captions before final captions when Gemini emits interim results.

4. Verify final English captions appear on the projector display.

5. Confirm the projector display shows final captions only:

   - No interim text.
   - No raw provider errors.
   - No stack traces.
   - No internal diagnostic messages.

## Stop the live session

1. Click `Stop Session` in the operator console.

2. Verify capture stops and the operator pipeline transitions out of the active state.

3. Verify the projector returns to the audience-safe fallback within approximately 10 seconds:

   ```text
   Translation temporarily unavailable
   ```

## Recovery notes

- If relay startup or session start fails because the Gemini model name is rejected, set `GEMINI_MODEL` to the currently supported Gemini Live model name and restart the relay:

  ```bash
  cd apps/relay
  GEMINI_MODEL=your-supported-live-model npx tsx src/server.ts
  ```

- If microphone capture does not start, confirm the page is running on `http://localhost:3000` or HTTPS. AudioWorklet and microphone capture require a secure browser context.

- If the projector shows anything other than final captions or the audience-safe fallback, stop the session and investigate before using the display in front of an audience.

## Pass criteria

The live verification run passes only when all of the following are true:

- Relay starts and logs `[relay] listening on port 8080`.
- Web app starts on `http://localhost:3000`.
- Operator console loads with microphone selection and `Start Session` controls.
- Projector initially shows `Translation temporarily unavailable`.
- Glossary input parses without errors.
- Starting the session activates microphone, relay, and provider stages.
- Thai speech or Thai audio produces English captions in the operator display.
- Final English captions appear on the projector.
- Projector never shows interim captions or raw errors.
- Stopping the session returns the projector to `Translation temporarily unavailable` within approximately 10 seconds.
