# 5. The user accepts the store's terms, not the server

Date: 2026-12-24 · Status: accepted

## Context

To send an SMS code, Gippo requires consent to its user agreement and to the processing of personal data: the field `personal_data_processing` in the request.

## Decision

The sign-in page has an empty checkbox with a link to the terms of Gippo. Without it the button is disabled, and the local server also refuses to ask for a code.

## Why

The site asks for this consent too, and only the user can give it. Always sending `true` would be simpler, but the server would then agree on behalf of a person who has not seen the terms.

## Consequences

- One more click at every login.
- The link to the terms is written in the code (`src/login.ts`). If Gippo moves the document, the link has to be changed by hand.
- An agent cannot finish a login alone, which is intended.
