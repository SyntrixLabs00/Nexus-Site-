# Monero checkout activation

The website code supports adding Monero to BTCPay invoices, but Monero must not be advertised as an available automatic payment method until the BTCPay instance is fully configured.

## Required BTCPay setup

1. Confirm the BTCPay Server version is compatible with the community-maintained Monero plugin (the current plugin listing requires BTCPay Server 2.3.7 or later).
2. Install and activate the official community Monero plugin on the BTCPay instance.
3. Configure the Monero node and wallet RPC services.
4. Configure the store's Monero wallet using the primary address, private view key, and restore height. Never provide the seed phrase or spend key to BTCPay.
5. Wait until the Monero node is synchronized and wallet RPC reports available.
6. Enable Monero for the Nexus store and verify a test invoice visibly offers both BTC and XMR.
7. Only after those checks, set the Cloudflare Worker plain-text variable `BTCPAY_XMR_ENABLED=true` and redeploy the Worker.

The checkout API defaults to Bitcoin only. Unless the variable is exactly `true`, the website does not include `XMR-CHAIN` in invoice payment methods and the shop tells customers Monero is not available for automatic checkout.

Do not add a Monero wallet address, private view key, seed, spend key, or node credentials to this repository or browser code. Keep credentials in the BTCPay server and Cloudflare secrets only.

## Website behavior

- `GET /api/checkout` returns `moneroEnabled: true` only when Bitcoin checkout is configured and the feature flag is enabled.
- Invoice creation requests `BTC-CHAIN` and `XMR-CHAIN` only when the feature flag is enabled.
- The invoice remains the source of truth: customers may pay only with methods actually displayed on that invoice.
- If Monero is not displayed by BTCPay, customers must not send XMR to a Bitcoin invoice or address.
