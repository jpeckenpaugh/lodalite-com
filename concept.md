Lodalite.com — Game Pending

One player uses a laptop as the display and a phone as a landscape gamepad. After pairing, the player can start, play, pause, and restart without touching the laptop.

Pairing

1. Open lodalite.com on the laptop. Load the existing Game Pending game and add Connect Controller to the title screen.
2. Show a QR code and a short pairing code. The QR opens the controller directly. For manual pairing, open lodalite.com/controller and enter the code.
3. Confirm the connection on both screens. Dismiss the QR overlay and focus New Game. In portrait, prompt the player to rotate the phone.

Phone controls

Fill the landscape viewport with a D-pad on the left, four large action buttons on the right, and Start and Select in the middle. Support simultaneous touches, sliding between directions, and visible press feedback. Prevent scrolling, text selection, and zoom gestures on the pad.

Control	Gameplay	Menus
D-pad	Move, aim, climb, duck	Navigate choices
A	Jump, hold to glide	Confirm
B	Attack	Back
X	Dash	
Y	Open sandbox power-ups	
Start	Pause or resume	Confirm
Select	Open restart confirmation	

Use the same navigation for power-up choices and the end-of-run screen.

Display and Wire

Run the existing game loop, physics, and rendering on the laptop. Feed keyboard and phone input into the same game actions. Keep keyboard play and fullscreen available.

Use a Cloudflare Worker with one Durable Object per session to relay WebSocket messages between one display and one controller. Expire pairing codes after use or timeout. Give the paired phone a reconnect token.

Send the complete button state as a bitmask with an increasing sequence number on every change and every 100 ms while connected. Ignore stale updates. Preserve short taps that begin and end between display frames.

Release buttons on touch cancellation or loss of focus. If the controller disconnects or goes silent for 500 ms, clear its input and pause gameplay. Reconnect automatically, start with neutral controls, and require Start to resume.

Keep round-trip time, input update rate, and display FPS behind a diagnostics toggle.

Playtest

Pair a real phone by QR. Start a run, move while jumping and attacking, select a power-up, pause, and restart using only the phone. Disconnect while holding a direction. Verify the game pauses, reconnects without stuck input, and resumes on Start. Repeat pairing with the manual code.
