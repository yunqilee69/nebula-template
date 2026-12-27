# Tencent Cloud and Alibaba Cloud CDN URL signing (Java research)

**Scope.** Provider-native URL authentication for Tencent Cloud CDN and Alibaba Cloud CDN, not the providers' control-plane API request-signing schemes. The per-type worked examples use MD5; Tencent's general CDN authentication API also lists SHA-256, but the per-type pages do not spell out its behavior. Implement the exact configured type and selected digest; the types are not interchangeable.

## Tencent Cloud CDN

Tencent documents four types: A, B, C, and D. The canonical inputs are the resource path beginning with `/` (not the hostname); MD5 is lowercase hex. Do not insert separators except those shown below.

| Type | URL shape | String hashed (UTF-8 bytes) | Timestamp / notes |
|---|---|---|---|
| A | `/{path}?sign={timestamp}-{rand}-{uid}-{md5}` | `{path}-{timestamp}-{rand}-{uid}-{pkey}` | Decimal Unix epoch seconds; `rand` 0–100 alphanumeric chars; `uid=0`. Query field name is the configured sign parameter (example `sign`). |
| B | `/{timestamp}/{md5}{path}` | `{pkey}{timestamp}{path}` | `timestamp` is UTC+8 `yyyyMMddHHmm` (minute precision). Tencent's Type B doc explicitly says URLs with query parameters are unsupported. |
| C | `/{md5}/{timestamp}{path}` | `{pkey}{path}{timestamp}` | `timestamp` is Unix epoch seconds in hex (omit `0x`). Query parameters are documented as unsupported. |
| D | `/{path}?sign={md5}&t={timestamp}` | `{pkey}{path}{timestamp}` | Unix epoch seconds, decimal or hex according to configured time format. Sign/time parameter names are configurable; documented defaults/examples are `sign` and `t`. |

Expiry for these types is based on timestamp + configured authentication URL validity duration; expired or mismatching signatures return 403. Tencent documents max configured validity 630,720,000 seconds. B/C strip their authentication path segments after successful verification for cache/origin use. A and D preserve the signed query on origin fetch (origin can ignore or re-check it); cache keys ignore configured auth fields. Tencent Type A/B/C pages explicitly require encoding Chinese/non-ASCII URL characters before signing and state that URL authentication does not support URLs with query parameters (the Type B/C caveat is especially explicit; confirm Type A/D behavior in the selected deployment/config rather than assuming generic query preservation).

**Primary sources:** [Tencent Type A](https://cloud.tencent.com/document/product/228/41623), [Type B](https://cloud.tencent.com/document/product/228/41871), [Type C](https://cloud.tencent.com/document/product/228/41624), [Type D](https://cloud.tencent.com/document/product/228/41625), and [configuration overview / sample code](https://cloud.tencent.com/document/product/228/41622). The four URL shapes and timestamp/hash ordering are also summarized by Tencent's [URL authentication scenario guide](https://cloud.tencent.com/document/product/228/76110). The per-type docs provide worked MD5 examples and the expiry and origin/cache behavior.

**Algorithm and availability caveats (2026-12):** Tencent's CDN [data type reference](https://cloud.tencent.com/document/product/228/30987) lists `md5` and `sha256` on the general `Authentication` object, and Tencent's [CDN release notes](https://cloud.tencent.com/document/product/228/6540) state that authentication configuration supports SHA-256 (2023-06-07). Neither source enumerates SHA-256 behavior separately for A/B/C/D, and each per-type formula page still describes MD5. Treat SHA-256 as a cloud capability that must be verified against the target domain/configuration; preserve the documented URL shape and encode the selected digest as lowercase hex. The same data type reference marks Type B as being upgraded and temporarily unsupported for configuration, while the separate Type B guide remains published. Application support therefore does not guarantee that a given Tencent account/control plane can enable Type B.

## Alibaba Cloud CDN

Alibaba CDN's current docs identify A, B, C, and F signing types. A/B/C use fixed shapes; F uses customizable signature/timestamp parameter names. Hash the relative object path (must begin `/`), not host or query. Type A/B/C docs say to URL-encode non-ASCII characters before signing; query parameters are excluded from the signed string. Use the same encoded path representation to construct the URL. Sources do not specify path case-folding/canonicalization: preserve path case and do not introduce normalization beyond the provider's explicit encoding rules.

| Type | URL shape | String hashed | Timestamp / notes |
|---|---|---|---|
| A | `/{path}?auth_key={timestamp}-{rand}-{uid}-{md5}` | `{path}-{timestamp}-{rand}-{uid}-{privateKey}` | Decimal 10-digit Unix seconds. `uid=0`; `rand` recommended UUID without hyphens. |
| B | `/{timestamp}/{md5}{path}` | `{privateKey}{timestamp}{path}` | UTC+8 `yyyyMMddHHmm`. |
| C | `/{md5}/{hexTimestamp}{path}` (or query form `?KEY1={md5}&KEY2={hexTimestamp}`) | `{privateKey}{path}{hexTimestamp}` | Hex Unix seconds. `KEY1`/`KEY2` are placeholders in the doc's example, not universal names. |
| F | `/{path}?sign={md5}&time={timestamp}` | `{privateKey}{path}{timestamp}` | Unix epoch seconds decimal or hex, configured per domain; default names `sign`, `time`, both customizable. F docs prohibit pre-existing query parameters because auth parameters are appended. |

Alibaba CDN verifies `timestamp + configured CDN TTL` against current time; expired or invalid MD5 returns 403. The configuration doc gives TTL 1–31,536,000 seconds (default 1,800). On success it strips auth parameters for cache key/origin fetch. **Important distinction:** Alibaba's URL-signing examples also model an application-server expiration offset: their `exp` input is `now + application TTL`, and they state effective expiry is `timestamp/exp + application TTL + CDN TTL`. If only CDN TTL is desired, sign a current timestamp; don't accidentally add application TTL twice. Type B converts its epoch input to `yyyyMMddHHmm`; Type C converts it to lowercase hex (`%x`). Type C format 2 and Type F use query fields.

**Primary sources:** [Alibaba Type A](https://help.aliyun.com/en/cdn/user-guide/type-a-signing), [Type B](https://help.aliyun.com/en/cdn/user-guide/type-b-signing), [Type C](https://help.aliyun.com/en/cdn/user-guide/type-c-signing), [Type F](https://help.aliyun.com/en/cdn/user-guide/authentication-method-f-description), [URL signing examples (Python reference implementations and TTL note)](https://help.aliyun.com/en/cdn/user-guide/url-signing-examples), and [configuration / supported settings](https://help.aliyun.com/en/cdn/user-guide/configure-url-signing).

## Java implementation checklist

- Encode the exact concatenated string as UTF-8 and output lowercase two-digit hex per byte. Use MD5 for the documented worked examples; for Tencent SHA-256, keep the same concatenation and URL shape but confirm behavior against the target CDN configuration because the general API lists the algorithm without per-type worked examples. Alibaba's official Python 3 examples explicitly hash UTF-8 bytes.
- Separate **URL path to hash** from query string and hostname. Include the leading slash. For Type B, format the timestamp in UTC+8; for Unix timestamps use UTC epoch seconds (timezone-independent). For hex types use lowercase hexadecimal without `0x`, unless provider configuration/example explicitly says otherwise.
- Avoid decoding/re-encoding an already percent-encoded path. Non-ASCII input must be encoded before hashing per the providers; exact percent-encoding must match the sent path. Preserve case and path separators.
- Make provider, type, parameter names, key, timestamp format, TTL, and query-preservation behavior explicit configuration. Keep private keys server-side; never log full signed URLs or keys.
- Validate MD5 against the official worked examples above, then verify each selected algorithm against the provider console or target domain. These digests are provider protocol compatibility, not recommendations for new proprietary signing designs.

The application adapter currently uses Type D's documented default `sign` / `t` parameter names and decimal timestamp. Tencent allows configurable parameter names for Type A/D and a decimal-or-hex timestamp choice for Type D; supporting these cloud-side options requires matching application settings, so deployments using non-default values must not assume generated links will validate until those controls are exposed.

## Evidence caveats

The provider docs are authoritative for each named scheme. They do **not** establish universal path case normalization; the safe implementation is byte-for-byte path preservation. Tencent's general sample page has some inconsistent Type A sample variable handling, so use the specific per-type algorithm pages rather than copying that sample wholesale. Alibaba's Type C page describes a timestamp generated for signing while the examples call the input an expiration time; reconcile this by treating the signed timestamp value and CDN-configured TTL as the actual verifier contract, as stated in the Type C and examples docs.
