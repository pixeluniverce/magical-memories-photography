# Guest OTP setup (Twilio Verify)

1. Create a Twilio account and upgrade it from trial (trial accounts only send to verified numbers).
2. Console → Verify → Services → Create new service (name e.g. “Magical Memories”). Enable the SMS channel.
3. Copy:
   - `TWILIO_ACCOUNT_SID` (Account Info on the console home page)
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_VERIFY_SERVICE_SID` (starts with `VA`)
4. Optional `DEFAULT_COUNTRY_CODE` (default `+91`) is added when a guest types a 10-digit number without a country code.

For SMS to Indian numbers, check Twilio’s current guidance on DLT registration for Verify; Twilio Verify uses pre-registered templates in many regions, but confirm for your account.

Rate limits built into the app: 5 codes per number per hour, 20 per IP per hour, 10 verification attempts per number per 15 minutes.
