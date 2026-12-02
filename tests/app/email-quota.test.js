// fix/app-batch2: the server's e-mail quota is used up (reply code "EMAIL_QUOTA", fix/server-batch2). The code
// screens say "We couldn't send your code right now, try again in a few minutes" instead of failing silently:
//   sign-up → code screen (the note), sign-in with an unconfirmed email → code screen (the note), resend on the code
//   screen (inline, short wait), forgot password (inline), resend on the reset code screen (plainError, short wait)
//   node tests/app/email-quota.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;

const MESSAGE = "We couldn't send your code right now, try again in a few minutes";

(async () => {
  console.log("── the helpers");
  const load = H.loader({});
  const q = load(path.join(H.SRC, "utils/emailQuota.js"));
  const pe = load(path.join(H.SRC, "utils/plainError.js"));
  ok(q.EMAIL_QUOTA_MESSAGE === MESSAGE, "the message is the agreed sentence");
  const quota503 = Object.assign(new Error("Request failed with status code 503"), { response: { status: 503, data: { code: "EMAIL_QUOTA", message: MESSAGE } } });
  const other503 = Object.assign(new Error("Request failed with status code 503"), { response: { status: 503, data: { message: "We couldn't send the email right now. Please try again in a minute." } } });
  ok(q.isEmailQuota(quota503) && q.isEmailQuota({ code: "EMAIL_QUOTA" }), "isEmailQuota reads an axios error or a reply body");
  ok(!q.isEmailQuota(other503) && !q.isEmailQuota(null) && !q.isEmailQuota({ code: "ACCOUNT_SUSPENDED" }), "…and nothing else");
  ok(pe.plainError(quota503, "fallback") === MESSAGE, "plainError shows the quota message (a 503 it would otherwise hide)");
  ok(pe.plainError(other503, "fallback") === "fallback", "other 503s still show the fallback (unchanged)");
  ok(pe.plainError({ response: { status: 400, data: { message: "Enter the 6-digit code." } } }, "fallback") === "Enter the 6-digit code.", "4xx messages unchanged");

  console.log("── the screens (source)");
  const signup = H.read("app/src/screens/SignupScreen.js");
  ok(/emailQuota: signupResponse\.data\.code === "EMAIL_QUOTA",/.test(signup), "sign-up tells the code screen the code wasn't sent because of the quota");
  const signIn = H.read("app/src/screens/SignIn.js");
  ok(/emailSent: data\.emailSent !== false,\s*emailQuota: data\.code === "EMAIL_QUOTA",\s*fromLogin: true,/.test(signIn), "sign-in (email not confirmed) passes emailSent and the quota to the code screen");
  const verify = H.read("app/src/screens/SignupVerifyScreen.js").replace(/\r\n/g, "\n");
  ok(/emailSent = true, emailQuota = false,/.test(verify), "the code screen reads emailQuota (off by default: older servers)");
  ok(/\{emailQuota\n\s*\? EMAIL_QUOTA_MESSAGE\n\s*: "The email may be delayed\. If nothing shows up in a minute, tap resend code below\."\}/.test(verify), "the note under the title says the quota message (else the old 'may be delayed' note)");
  ok(/if \(isEmailQuota\(err\)\) \{\n\s*\/\/[^\n]*\n\s*setCooldown\(RESEND_SECONDS\);\n\s*setError\(EMAIL_QUOTA_MESSAGE\);\n\s*return;\n\s*\}/.test(verify), "resend on the code screen: the message inline and a short wait before the next try");
  const forgot = H.read("app/src/screens/ForgotPassword.js").replace(/\r\n/g, "\n");
  ok(/if \(isEmailQuota\(err\)\) \{\n\s*setError\(EMAIL_QUOTA_MESSAGE\);\n\s*return;\n\s*\}/.test(forgot), "forgot password: the message inline (not a pop-up)");
  const reset = H.read("app/src/screens/VerifyOTPScreen.js");
  ok(/else if \(isEmailQuota\(err\)\) setCooldown\(60\);/.test(reset) && /Alert\.alert\(isEmailQuota\(err\) \? 'Code not sent' : 'Error', plainError\(err, /.test(reset), "reset code screen: 'Code not sent' with the message (plainError) and a short wait");

  done();
})();
