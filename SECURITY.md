# Security

## Model
A static client-side app: no server code, database, accounts or API keys.

## Measures
- Text from external sources is inserted with `textContent` or text nodes, not `innerHTML`.
- External links opened in a new tab use `rel="noopener"`.
- Cache cleanup removes only keys prefixed `tc1:`. Other scripts on the same origin can still read them.

## Known limits
- CDN scripts run with full page access and have no Subresource Integrity hashes. For production, self-host them or add hashes where possible, and replace the Tailwind CDN with a built stylesheet.
- No Content Security Policy is set.
- Cached data is not encrypted.

## Reporting a vulnerability
Report privately to the repository owner, using the host's private vulnerability reporting if available. Do not put exploit details in a public issue. Include steps to reproduce, the browser and the impact.
Maintainer: add a contact address here before publishing.
