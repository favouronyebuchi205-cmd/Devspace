# SABI AI mobile authentication setup

The mobile app is connected to the DEVSPACE Supabase project using its project URL and **publishable** client key. The publishable key is intentionally client-side; never use a Supabase `service_role` or secret key in the app or an APK.

## Enable email verification codes

In Supabase Dashboard, open the DEVSPACE project:

1. Go to **Authentication → Providers → Email** and make sure email/password sign-up is enabled and **Confirm email** is enabled.
2. Go to **Authentication → Emails → Confirm signup**.
3. Change the message to include the OTP token variable `{{ .Token }}` (six-digit code), rather than only a confirmation link. Example:

   ```html
   <h2>Verify your SABI AI account</h2>
   <p>Enter this verification code in SABI AI:</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
   <p>This code expires. If you did not request it, you can ignore this email.</p>
   ```

4. Save the template. The app submits the code with `verifyOtp({ email, token, type: "signup" })`.
5. For dependable production delivery, configure **Authentication → Emails → SMTP Settings** with an email provider you control. Supabase's default mail service is intended for limited testing and has strict delivery/rate limits.

## Password reset

The app requests a reset email. Configure the **Reset Password** email template and the project's Site URL / allowed redirect URLs if you later enable a link-based in-app password update flow. The current mobile screen reports the reset request; it does not yet implement a deep-link password replacement screen.

## Build environment

Optional overrides:
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The app includes the DEVSPACE project's public URL and publishable key as fallbacks so a local/CI build can connect without putting any server secret in the binary.

## Acceptance test before release

Use a dedicated test inbox and verify:
- new account creation;
- six-digit signup email arrives;
- wrong and expired codes are rejected;
- correct code verifies the email and opens the workspace;
- app restart restores the signed-in session;
- sign-out and returning-user sign-in;
- password-reset email delivery;
- resend rate limiting and duplicate signup handling.

Do not call the email flow production-ready until these checks pass with the project's actual email delivery settings.
