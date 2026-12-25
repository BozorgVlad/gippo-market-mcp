# 2. Use the web API of the site

Date: 2026-12-23 · Status: accepted

## Context

The Gippo site is a web application that gets its data as JSON from `app.willesden.by/api`. The server has to search, read orders and change the cart.

## Decision

Send the same requests as the site does, straight from Node.js, with an honest `User-Agent` that names this project as unofficial. The formats were taken from the public code of the site.

## Why

The catalogue is plain JSON and needs no login, the login is a code from an SMS, and no captcha was found in the code of the site. The cart is changed by simple requests. This fits the scheme of the Green server, so its client, login and errors could be reused.

Other ways, such as asking Gippo for official access or driving a browser, are not in the notes for this store. The reason was not recorded.

## Consequences

- The site can change the API without warning. The server checks that the main fields are present and reports a changed site instead of an empty result.
- What the API cannot do, the server cannot do: sorting by price does not work, and search is as loose as on the site.
- Parts that could not be tried on a live account were written from the code of the site only: past orders with contents and switching between two addresses.
- Requests go one at a time to stay gentle with the site, so long lists are slow.
- The server does not get around any protection of the site. If a check appears, it stops working and says that the answer was unexpected.
