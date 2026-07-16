# Recovery Jeopardy

A zero-dependency, multiplayer Jeopardy-style game for a recovery group.

## Run it

1. Double-click `start-game.bat`; the host page opens automatically in your browser.
2. Keep the small “Recovery Jeopardy” server window open while playing.
3. Players on the same Wi-Fi open the player address and enter the room code.

Game rooms live in memory and reset whenever the server window closes.

## Put it online with Render

1. Upload this folder to a GitHub repository.
2. In Render, choose **New → Blueprint** and connect that repository.
3. Approve the included `render.yaml` configuration.

Render will provide a public `onrender.com` address that works across different networks.
On the free plan, the first visit after 15 minutes of inactivity can take about a minute,
and active rooms reset if the service restarts or sleeps.

## Notes for the host

- On subjective clues, accept a well-defended alternative interpretation.
- “Incorrect” subtracts the clue value, as in Jeopardy.
- Daily Double wagers are capped at the greater of the player’s score, the clue value, or the round maximum.
- Avoid pressuring anyone to disclose personal history. Keep relapse and trauma out of punchlines.
