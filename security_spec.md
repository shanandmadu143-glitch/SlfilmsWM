# Security Specification — Wasana AI (WebForge) Firestore Rules

## 1. Data Invariants
1. **User Profile Isolation (`/users/{userId}`)**: A user profile may only be read, created, or updated by the verified user whose `request.auth.uid == userId`. List queries across `/users` are strictly forbidden to prevent PII enumeration.
2. **Project Ownership (`/projects/{projectId}`)**: Every `WebProject` must have an immutable `ownerId == request.auth.uid`, validated ID format (`^[a-zA-Z0-9_-]+$`), bounded field lengths matching `firebase-blueprint.json`, and server-enforced `createdAt`/`updatedAt == request.time`.
3. **Revision Master Gate (`/projects/{projectId}/revisions/{revisionId}`)**: A `ProjectRevision` cannot exist without a parent `WebProject` owned by `request.auth.uid`, verified atomically with `getAfter()`/`get()` on `/projects/{projectId}`, with `projectId` and `ownerId` strictly matching the path and authenticated user.
4. **Verified Identity**: All authenticated reads/writes require `request.auth != null && request.auth.token.email_verified == true`.
5. **10-Digit Web Call Directory (`/phoneDirectory/{phoneNumber}`)**: Each Google-authenticated user claims a unique `07XXXXXXXX` 10-digit identifier whose `ownerUid == request.auth.uid` and `phoneNumber == docId`. List queries are strictly denied (`allow list: if false`) so directory scraping is impossible; signed-in callers can only look up an exact 10-digit number (`get`), and only non-PII `displayName` + `ownerUid` are stored.
6. **Private Saved Notes (`/users/{userId}/notes/{noteId}`)**: Every `SavedNote` belongs strictly to `userId == request.auth.uid` with immutable `id` and `ownerId == request.auth.uid`, validated ID formats, bounded `title` (`1..160`) and `content` (`1..4000`), and server timestamps. Only the verified owner can read, list, create, update, or delete their own notes.
7. **Private Call Logs & Friend Contacts (`/users/{userId}/callLogs/{logId}`, `/users/{userId}/contacts/{contactId}`)**: Strictly isolated to `isOwner(userId)` with validated 10-digit `07XXXXXXXX` phone format, bounded durations (`0..86400`), and immutable `id`/`ownerId`/`createdAt`.
8. **Direct Messages (`/directMessages/{messageId}`)**: Strictly readable/listable ONLY when `senderUid == request.auth.uid || recipientUid == request.auth.uid`. On creation, `senderUid == request.auth.uid`, `recipientUid != request.auth.uid`, `read == false`, `createdAt == request.time`, and recipient's phone directory ownership is verified. On update, ONLY `recipientUid` may flip `read` from `false` -> `true` (terminal read state lock).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated project read/write**: `GET /projects/proj_1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified email spoof**: Authenticated user with `email_verified == false` attempting `CREATE /projects/proj_1` -> `PERMISSION_DENIED`.
3. **Cross-user profile PII peek**: User B reading `GET /users/userA` -> `PERMISSION_DENIED`.
4. **Users & phoneDirectory scraping**: `LIST /users` or `LIST /phoneDirectory` by any user -> `PERMISSION_DENIED`.
5. **Cross-user project or phone spoofing**: User B creating `/projects/proj_x` with `ownerId: "userA"` or claiming `/phoneDirectory/0771234567` with `ownerUid: "userA"` -> `PERMISSION_DENIED`.
6. **Shadow/ghost field injection**: User A creating `/projects/proj_1`, `/users/userA/notes/n1`, `/users/userA/callLogs/c1`, `/users/userA/contacts/0771234567`, or `/directMessages/m1` with extra `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` check).
7. **Owner or sender takeover**: User A creating `/directMessages/m1` with `senderUid: "userB"` or updating `/users/userA/notes/n1` (`ownerId: "userB"`) -> `PERMISSION_DENIED`.
8. **Backdated timestamp attack**: Creating any record with client-forged `createdAt != request.time` -> `PERMISSION_DENIED`.
9. **ID & phone format poisoning**: Creating `/phoneDirectory/123` or `/directMessages/../../../etc` -> `PERMISSION_DENIED`.
10. **Denial-of-Wallet payload**: Creating `/directMessages/m1` with `body` > 2000 chars or `/users/userA/notes/n1` with `content` > 4000 chars -> `PERMISSION_DENIED`.
11. **Third-party direct message eavesdropping**: User C reading or listing `/directMessages/m1` between User A and User B -> `PERMISSION_DENIED`.
12. **Unread message tampering**: Sender or third party updating `body` or `read` on `/directMessages/m1` -> `PERMISSION_DENIED`.
