# Security Policy

## Supported versions

W1 is a client-side browser game. Security fixes are provided for the latest release line:

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |
| < 1.0   | No        |

## Reporting a vulnerability

**Please do not open public GitHub issues for security problems.**

Report vulnerabilities privately through GitHub's [Security Advisories](https://github.com/BanguDevClub/W1/security/advisories/new) form for this repository. This keeps details confidential while a fix is prepared and credited.

If GitHub Security Advisories are unavailable to you, contact the BanguDevClub maintainers privately through GitHub (for example, via a direct message to a maintainer listed on the [BanguDevClub organization](https://github.com/BanguDevClub)) before disclosing anything publicly.

### What to include

- A clear description of the issue and its potential impact.
- Affected files, version/commit, browser and operating system.
- Reproduction steps or a minimal proof of concept.
- Any suggested mitigation or fix (optional).

Please allow a reasonable amount of time for maintainers to respond and coordinate disclosure before publishing details.

## Scope

W1 has no backend, accounts, database or server-side application logic. In-scope examples include:

- Cross-site scripting (XSS) or HTML injection in the UI, results rendering, driver labels, URLs or `localStorage` handling.
- Unsafe dependency behaviour reachable through the app or its maintenance scripts.
- Path traversal or unsafe file serving in `scripts/start.ts` (the optional local production static server).
- Denial-of-service issues in the client that break the page for other users in realistic ways (for example, malicious shared URLs or persisted preferences).
- Supply-chain concerns in the repository's scripts and build configuration.

Out of scope:

- Vulnerabilities requiring an attacker to already control the victim's browser, device, extensions or `localStorage`.
- Missing security headers on arbitrary third-party static hosts that serve `dist/` on our behalf.
- Issues in third-party packages that are not reachable through W1 (still welcome as a dependency update PR, if public).
- Social engineering or physical access.

## Safe harbour

We will not pursue legal action against good-faith security research that follows this policy, avoids privacy violations, avoids service disruption, and gives maintainers reasonable time to fix the issue before public disclosure.

## Hardening notes for contributors

- Never commit secrets, tokens or personal API keys.
- Avoid `innerHTML` with untrusted data; prefer `textContent` and DOM APIs.
- Keep dependencies current and run `bun run audit` / `bun run outdated` when updating packages.
- When changing `scripts/start.ts`, preserve path-traversal checks and MIME handling.
- Validate any new persisted preferences through `sanitizeConfig` before use.

## Acknowledgements

We appreciate responsible disclosure and are happy to credit reporters in the release notes unless you prefer to remain anonymous.
