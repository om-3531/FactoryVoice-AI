# FactoryVoice AI — 1–2 minute demonstration

Use the isolated synthetic setup in the README. Rehearse the latest UI first. Real transcription is unverified; use typed input or clearly labeled mock voice unless you have successfully tested browser speech. Browser speech may send audio to an external service. Local Whisper's model has not been downloaded or verified.

1. **Problem (10 seconds):** “Factory reports can be multilingual and repeated. FactoryVoice brings the report, prior context and human decisions into one workflow. All data here is synthetic.”
2. **Worker (20 seconds):** Select Marathi and type `मशीनमधून खूप आवाज येत आहे.` Prepare the draft. When asked for the machine, enter `m1 मोटर`. Review the machine and symptom, then explicitly confirm. Alternatively use `m1 overheating and vibration` for seeded duplicate examples. Show the similar-issue warning when present.
3. **Supervisor (30 seconds):** Open the new incident. Show synthetic machine memory, supporting document labels and duplicate radar. Start review, enter a proposed action, explicitly approve it, and assign `t1`. Suggestions are advisory; approval is human.
4. **Technician (20 seconds):** Switch to `t1`, open the work order, confirm start, and resolve with “Synthetic inspection completed.”
5. **Close (15 seconds):** Return to supervisor and show the resolved work order, maintenance history and audit. A previous controlled Gemini ADK read-only tool probe and embedding connectivity succeeded; this demo uses deterministic chat and mock knowledge. Gemini Enterprise is not connected and real voice transcription has not succeeded. No factory equipment is controlled.

Record locally with legible labels, avoid credentials and personal information, and review the video and required duration before submitting. If a step fails in rehearsal, report it instead of staging an unverified result.
