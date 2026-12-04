# 0006. Code travels in the URL fragment, never to a server

A learner shares a piece of code as a link: `#share=<code>` after the app address. The code is encoded into the fragment only. A browser never sends the fragment to a server, so ScoreWeave stores no learner code and sees none. **Open on strudel.cc** works the same way: the address is built on the device and opened in a new tab. The app removes the fragment from its own address after reading it.

Own **Voice Sounds** stay on the device. In a shared link or a strudel.cc address each voice name is replaced by `piano`, and the opener is told so in a note. Opening a shared link asks before it replaces code the learner has not kept.

Considered and rejected:
- A short link kept on a server. It needs storage of learner code, accounts or abuse handling, and it breaks the promise that learner code stays on the device.
- Query parameters. They are sent to the server and appear in logs.
- Sharing recorded voices. The audio is personal; sharing it needs consent and storage that the project does not have.
