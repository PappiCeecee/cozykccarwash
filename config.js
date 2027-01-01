/* Cozy K.C Car Wash — form settings. This is the ONLY file you need to edit to switch the forms on.

   Every form on the site (booking request, message, Cozy Deals request) is emailed to the business by Web3Forms.
   How to get the key (free, 2 minutes):
     1. Go to https://web3forms.com and enter the inbox that should receive the requests (cozykc.carwash@gmail.com).
     2. They email you an "Access Key". Paste it between the quotes below and save.
     3. Send one test booking and one test message from the live site, and check your Spam folder the first time.

   The access key is meant to be public (it only lets people send email TO your inbox, nothing else), so it is safe in a
   public repo. Never put any other secret in this site. While the key is empty the forms say they are being set up
   and send nothing. */
window.CKC_FORM = { key: '' };

/* Email verification (optional, off while the address is empty).
   When the verification service in backend/ is running, paste its public address here, for example
   'https://cozykc-verify.onrender.com'. Booking requests then ask the customer to confirm their email with a 4-digit
   code, and a confirmed browser is remembered for 30 days. Nothing secret belongs in this file. */
window.CKC_API = { url: '' };
