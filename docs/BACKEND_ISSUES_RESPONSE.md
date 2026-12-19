# IMCITY API: response to "issues for the backend"

Date: 2026-12-19. Each item was checked against the backend code, and the fixes were tested on a local server with a freshly migrated and seeded database.

> **Not deployed yet.** `https://api.imcity.am` behaves as before until the backend is released.

## Read first: changes that can break current app code

| Change | What to do |
|---|---|
| `going_count`, `places_count`, `likes_count`, `replies_count` are now **numbers** | Parse them as numbers. If you convert from string today, accept both until the release is live. |
| `price` is **still a string** (`"19000.00"`) | No change. It is a decimal (money) value and stays that way. |
| `GET /events` default order: upcoming and ongoing first, finished last | Remove any client-side reordering. |
| `POST /users/reset-password` now requires the code to have been verified first | Keep the order: forgot-password → verify-forgot-password-code → reset-password, with the same token. You have 15 minutes after the code is accepted. |
| `sort_field` accepts only `id`, `start_date`, `end_date`, `price`, `createdAt`; `sort_order` only `ASC`/`DESC` | Other values get 400. |
| Verification and reset tokens work only for their own step | Do not use `verification_token` as an access or refresh token. Tokens issued before the release are rejected, so a sign-up or reset in progress must be restarted. |

## Status by item

| # | Status | Summary |
|---|---|---|
| 1 | Fixed | Goings rows now include `event` |
| 2 | Fixed | Event list rows have the missing fields |
| 3 | Fixed | New default order and `period` filter. Date filters already existed |
| 4 | Fixed | `city_id` on places and events |
| 5 | Fixed | Armenian and Russian category names |
| 6 | **Not changed** | Needs a product decision |
| 7 | Fixed | `place_section_id` on items |
| 8 | Fixed | Category fields on `/places/{id}` |
| 9 | Mostly fixed | Boolean bug fixed. `emotion_id` is intentional |
| 10 | Fixed | Search matches all languages |
| 11 | Fixed | `emotion_ids` filter |
| 12 | Fixed | `logo`, `city_id`, `city_name` |
| 13 | Fixed | 404 |
| 14 | Partly | Counts are numbers, `price` stays a string |
| 15 | Fixed | |
| 16 | Answered | Intended |
| 17 | No change | Test data |
| 18 | Answered | See below |
| 19 | **Open** | Cause not confirmed, needs server logs |
| 20 | Partly | API limit raised. nginx still to be changed |
| 21 | Fixed | |
| 22 | Fixed | New `has_password` |
| 23 | Not built | New features |
| 24 | Answered | Needs owner confirmation |
| 25 | Answered | Note the review rules |
| 26 | Close | Intended |
| 27 | No change | |

## Details

### 1. `GET /events/goings`
Each row keeps its old keys and adds `event`, which has the same shape as a `GET /events` row (without `has_user_emotion`).

### 2. `GET /events` rows
Added: `description`, `address`, `place_name`, `place_image`, `place_logo`, `city_id`, `city_name`, `event_category_id`, `category_name`, `going_count`, `is_going`. `category_name` is the **event** category, as in `/events/{id}`.

### 3. Order and dates
- Without `sort_field` or `sort_order`: upcoming and ongoing events (soonest first), then finished ones (latest first). Among upcoming events, those matching the signed-in user's emotions still come first.
- New: `period=upcoming` (includes ongoing) or `period=past`.
- The report says there is no date filter or sorting. There already was, under other names: `start_date` (starts on or after), `end_date` (ends on or before), `sort_field`, `sort_order`.

### 4. City
`GET /places?city_id=1`, `GET /events?city_id=1`. An event's city is its place's city.

### 5. Category names
Translated for all 12 categories and 13 sub-categories. Names already edited in the admin panel are not overwritten.

### 6. Addresses (not changed)
Places and events store a single `address` string; only names and descriptions have translations. Localized addresses would need new database columns, new input fields in the create/edit forms and the admin panel, and someone to enter the text. Until the owner decides, show the address as is.

### 7. and 8.
- Item list and item detail return `place_section_id`.
- `GET /places/{id}` returns `category_id`, `category_slug`, `category_name`, `sub_category_id`, `sub_category_slug`, `sub_category_name`, `city_id`.

### 9. Filters
- `is_featured=false` and `is_active=false` now mean false (the string was read as true). The same bug in `/notifications?read=false` is fixed.
- `/events?category_id=` and `?sub_category_id=` now filter by the place's category.
- `emotion_id` was **not** ignored: it is intentional and only moves matching rows to the top. Use `emotion_ids` (item 11) to filter.
- Places have no "featured" flag. Don't send `is_featured` to `/places`; it has no effect.

### 10. Search
`search` on `/places` and `/events` matches the name in any language. The 3-character minimum is unchanged.

### 11. Emotion filter
`emotion_ids=1,3` on `/places` and `/events` returns rows having **any** of them.

### 12. to 15.
- Place rows have `logo`, `city_id`, `city_name`.
- `/places/{id}/detail` and `/events/{id}/detail` answer 404 for a missing id.
- Nested sub-categories have `places_count` and `category_id`.

### 16. Working times
- No separate GET is intended; they come inside `/places/{id}`.
- `breaks: [{ "start": "14:00", "end": "15:00" }]` is accepted by `PUT /places/{id}/working-times`.
- Body: `{ "working_times": [ { "weekday": "monday", "start_time": "09:00", "end_time": "18:00", "is_working_day": true, "breaks": [] }, … ] }` with all 7 weekdays, no duplicates.

### 17. Test data
Placeholder images, social links and random event categories are expected from a seeder.

### 18. Request bodies and responses
The request DTOs do show their fields in Swagger when the current code is built. If production shows them empty, it is probably running an older build.

| Request | Body |
|---|---|
| `POST /users/change-password` | `old_password`, `password` (min 6) |
| `POST /follows` | `id`, `type` (`place` or `event`); toggles |
| `POST /reviews` (multipart) | `entity_id`, `entity_type`, `user_latitude`, `user_longitude`, optional `text`, `is_public`, `emotion_ids` (max 3, `1,3`), `images` (max 3) |
| `POST /events/{id}/invite` | `invitee_id` (only the event owner, only to a contact) |
| `POST /contacts/request` | `receiver_id` (user id) |
| `POST /contacts/accept`, `/reject` | `request_id` = the `id` of the row in `/contacts/pending` |
| `DELETE /contacts/{id}` | the **contact row's** `id` from `GET /contacts`, not the user id |
| Place section (JSON) | `en`, `hy`, `ru` as `{ title, description? }`, optional `is_active` |
| Item (multipart) | `en`, `hy`, `ru` as `{ title, description? }`, optional `price`, `currency`, `order`, `place_section_id`, `image` |

- **Multipart nested fields** (`en`, `hy`, `ru`, `social_links`): send a JSON string.
- **`social_links`**: `[{ "platform": "facebook", "url": "https://…" }]`, platform is `facebook`, `instagram`, `tiktok` or `website`. Existing seed data uses `type` instead of `platform` (seeder now corrected for future runs), so read both for now.
- **`POST /users/update-profile` → `emotion_ids`**: send a comma-separated **string** (`"1,3"`). A JSON array is silently ignored.

Responses (read from the code):

| Endpoint | Shape |
|---|---|
| sign-in, refresh-token | `{ user, access_token, refresh_token }` |
| sign-in with unverified email | `{ message, verification_token }` |
| current-user (and `user` above) | `id, email, first_name, last_name, avatar, phone_number, locale, city_id, email_verified, role, has_password, emotion_ids` |
| update-profile-image | `{ message, user }` |
| `/events/invitations` row | `id, inviter_id, invitee_id, event_id, status, createdAt, updatedAt, event { id, slug, start_date, end_date, image, translation { name, description } }, inviter { id, first_name, last_name, avatar }` |
| `/notifications` row | `id, user_id, type, reference_type, reference_id, title, body, read, createdAt, updatedAt` |
| `/notifications` unread count | `{ count }` |
| `/contacts`, `/contacts/sent` row | contact row with `contact { id, first_name, last_name, email, avatar, phone_number }` |
| `/contacts/pending` row | same, but the person is under `user` |
| `/users/list` row | `id, first_name, last_name, avatar, email, contact_status`; `meta.pages` (not `pages_count`) |
| `/follows` row | `id, type, name, item_id, image, createdAt` |

Notification types:
- `event_invitation`: `reference_id` is the **invitation id** (use it with `/events/invitations/{id}/accept` or `/reject`).
- `contact_request`: `reference_id` is the **request id**.
- `title` and `body` are English only, so build the text from `type`.

### 19. Uploads answering 500 (open)
This could not be reproduced without the production storage. The likely cause is Google Cloud Storage setup on the server (the `config/gcp-key.json` file is not in git, or the service account or bucket permissions are wrong), but the server logs are needed to confirm it. Please retest after the release and send the time of a failing request. An unreadable image now answers 400 instead of 500.

### 20. Upload size
The API limit is raised from **2 MB to 10 MB per file**, and photos are now rotated according to their EXIF orientation. nginx (about 1 MB) is server configuration and still has to be raised; until then large photos get 413.

### 21. Password reset
- A bad or expired token answers 400.
- `forgot-password` returns `{ message, verification_token }`.
- The code check returns `{ "message": "Success" }`, with no new token. Send the same token to `reset-password`.

### 22. Google / Facebook accounts
- The user object has `has_password`. Hide "Change password" when it is `false`.
- If called anyway, the API answers 400 with `code: "PASSWORD_NOT_SET"`.

### 23. Missing endpoints
Chat, user profile by id, block/mute, stats, analytics, notification preferences, account deletion, email/phone change, extra profile fields, phone sign-up and support are new features and were not built. Note that app stores generally require in-app **account deletion**, so it should be planned before release.

### 24. `/mobile` versions
The server only stores these values and compares nothing. Treating them as the minimum supported version when `force_update` is on is reasonable; the owner should confirm it, since they set the values.

### 25. Assumptions
- **Emotion = `POST /reviews` with `emotion_ids`:** yes. The API also requires: the user within **50 m** (send `user_latitude`, `user_longitude`), one review per place/event per 24 hours, and at most 3 places and 3 events per day. Show these 400 errors to the user.
- **Favorite = follow:** yes.
- **Memories = review photos:** there is no separate memories endpoint; confirm with the owner that this is what the screen should show.
- **"List" tab = sections and items:** yes.

### 26. Attractions
`/places/attractions` is an admin route. `/places?category_id=<attractions>` is the right way.

## Other fixes found during the review

- `?lang=hy` (also `locale`, `x-language-code`) was rejected with 400 on list endpoints. It works now.
- `GET /follows?type=place` or `type=event` filtered on a column that does not exist. Fixed.
- **Security:** a password could be reset without the emailed code, and the reset token could be exchanged for a login.
- **Security:** `sort_field` on `/events` allowed SQL injection.
- **Security:** passwords were written to the server log on sign-in.
- **Security:** an owner could edit another place's working time by its id.

## For the backend release (not for the app)

1. Run the two new migrations **before** starting the new code (check `npx sequelize-cli db:migrate:status` first). Without the `verified_at` column, sign-up and password reset fail.
2. Raise nginx `client_max_body_size` (for example to `20m`).
3. Check that the admin panel and website still work with numeric counts, the new event order and the stricter `sort_field` and password reset.
