# Booking requests use WhatsApp click-to-chat, not the WhatsApp Business API

A Player's Booking Request opens their own WhatsApp with a pre-written message to the Venue's Booking Number. The message includes a confirm/reject link back to the platform, and that link (or the owner dashboard) is what locks the Slots. We chose this over the WhatsApp Business Cloud API, which offers in-chat Confirm/Reject buttons and automatic locking, because click-to-chat is free, needs no Meta business verification or template approval, and can ship in weeks.

## Consequences

- A slot locks only if the owner taps the link or uses the dashboard. Replying "ok" in the chat does nothing to the system, so owner onboarding has to teach this.
- The link passes through the Player's hands, so having it doesn't prove you are the Venue. Confirming or rejecting also needs the **Venue PIN** (added 30 Dec 2026). Each phone asks for it once. Without the PIN, the same link is the Player's status page.
- The platform cannot send WhatsApp messages on its own (reminders, notices that a booking was confirmed). The Player finds out from the owner's reply or from a status page.
- Moving to the Business API later is the expected next step once owners have shown they will confirm requests.
