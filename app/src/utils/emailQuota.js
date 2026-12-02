// app/src/utils/emailQuota.js
// The server's e-mail quota is used up (fix/server-batch2): replies carry code "EMAIL_QUOTA". The code screens
// (sign-up, sign-in, forgot password) show this message instead of failing silently.
export const EMAIL_QUOTA_MESSAGE = "We couldn't send your code right now, try again in a few minutes";

/** a reply body (or an axios error) says the e-mail quota is used up */
export function isEmailQuota(dataOrError) {
  const d = dataOrError?.response ? dataOrError.response.data : dataOrError;
  return d?.code === "EMAIL_QUOTA";
}
