# CueBooking.lk

A platform for players in Sri Lanka to find nearby billiard venues and book a table for a time slot, with the venue confirming each booking over WhatsApp.

## Places and people

**Venue**:
A physical place where people play, with an address, opening hours, a public profile and one or more **Tables**. What players search for.
_Avoid_: Club, shop, owner profile

**Listed Venue**:
A **Venue** that Players can find on the homepage: it is an **Approved Venue**, its **Owner** has published it, and the Owner's free trial or **Subscription** is current. It can be anywhere in Sri Lanka.
_Avoid_: Active venue, live venue

**Approved Venue**:
A **Venue** an admin has checked is real, by a visit or a video call, and whose **Booking Number** has been tested. Only an admin can approve, and approval alone does not list the Venue.
_Avoid_: Verified venue, published venue

**Town**:
The city, town or suburb a **Venue** is in, such as Balangoda or Nugegoda. Each Town belongs to one **District**.
_Avoid_: Area, location

**District**:
One of Sri Lanka's 25 administrative districts, such as Ratnapura. Colombo is both a District and a Town, so say which one is meant.
_Avoid_: Area, region, province

**Owner**:
A person who manages one or more **Venues** on the platform and pays the **Subscription**.
_Avoid_: Seller, merchant, board owner

**Booking Number**:
The WhatsApp number a **Venue** receives **Booking Requests** on. It may belong to a manager rather than the **Owner**.
_Avoid_: Owner phone, contact number

**Venue PIN**:
The 6-digit secret that lets whoever holds the **Booking Number** confirm or reject **Booking Requests** from a link. An admin gives each **Venue** its own, and **Players** must never have it.
_Avoid_: Password, code

**Player**:
A person who requests a booking, identified by name and WhatsApp number. Does not need an account.
_Avoid_: User, customer, guest

## Tables and time

**Table**:
A single bookable playing surface at a **Venue**, with a **Game Type** and a price per hour. Players may call it a "board" in the interface, but the domain term is Table.
_Avoid_: Board

**Game Type**:
The kind of game a **Table** is for, e.g. snooker, pool or 8-ball.
_Avoid_: Category, table kind

**Slot**:
A 30-minute block of a **Table**'s time within the **Venue**'s opening hours. Bookings cover one or more back-to-back Slots.
_Avoid_: Time slot, period, session

## Booking

**Booking Request**:
A **Player**'s request for one **Table** over a run of back-to-back **Slots**. It stays pending until the **Venue** confirms or rejects it.
_Avoid_: Reservation, order

**Hold**:
The temporary block a pending **Booking Request** places on its **Slots**, so no other **Player** can request them. It lasts until the **Venue** responds or 30 minutes pass, whichever comes first, and ends no later than the booking's start time.
_Avoid_: Lock, reservation

**Expired Request**:
A **Booking Request** whose **Hold** ran out before the **Venue** confirmed or rejected it, or that the **Player** replaced with a changed one. Its **Slots** become available again.
_Avoid_: Timed out, cancelled

**Booking**:
A **Booking Request** the **Venue** has confirmed. Its **Slots** are locked and no longer shown as available.
_Avoid_: Reservation, confirmed request

**Cancelled Booking**:
A **Booking** the **Owner** called off after confirming it, for example when the **Player** asks over WhatsApp. Only Owners can cancel, from the dashboard. Its **Slots** become available again.
_Avoid_: Cancelled request, refund

**Minimum Booking Length**:
The shortest run of **Slots** a **Venue** accepts in one **Booking Request**. Each Venue sets its own.
_Avoid_: Minimum duration, minimum slots

**Blocked Slot**:
A **Slot** the **Venue** has marked busy for play that did not come through the platform (walk-ins, maintenance). It shows as unavailable, like a **Booking**.
_Avoid_: Busy slot, manual block

**No-show**:
A **Booking** whose **Player** never arrived, as marked by the **Venue**. The **Owner** can see a WhatsApp number's past No-shows when deciding on a **Booking Request**. Numbers are never blocked automatically.
_Avoid_: Missed booking, absence

## Business

**Subscription**:
The monthly fee an **Owner** pays to keep their **Venues** listed on the platform. It starts with a free trial, and when it lapses the Owner's Venues are no longer **Listed Venues**.
_Avoid_: Plan, membership, fee

**Launch Area**:
A town where the platform starts signing up **Venues**: Colombo and Balangoda. It does not limit where a **Listed Venue** can be, and Players never see the term.
_Avoid_: Region, market, city
