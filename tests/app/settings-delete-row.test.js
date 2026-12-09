// feat/delete-account: settings has a "delete account" row (account group) that opens the existing delete flow, so the
// steps on gettdc.pk/delete-account are profile → settings → delete account. The flow itself is unchanged: three steps,
// "delete my account" typed, DELETE /auth/delete-account. The "log out" sheet keeps its own way in.
//   node tests/app/settings-delete-row.test.js
const H = require("./harness");
const { ok, done } = H.counter();

const src = H.read("app/src/screens/Social/SettingItem.js");
const account = src.slice(src.indexOf('<Group title="account">'), src.indexOf("</Group>", src.indexOf('<Group title="account">')));
const row = account.match(/<SettingItem\s+icon="trash-outline"\s+label="delete account"\s+danger\s+onPress=\{openDeleteModal\}\s+last\s*\/>/);
ok(!!row, 'settings → account group: a "delete account" row (danger) that opens the delete flow', account.slice(-500));
ok((account.match(/\blast\b/g) || []).length === 1 && account.trim().endsWith("/>"), "…it's the last row of the group (only one row marked last)");
ok(/const openDeleteModal = \(\) => \{[\s\S]*?setDeleteStep\(1\);[\s\S]*?setShowDeleteModal\(true\);/.test(src), "openDeleteModal starts the flow at step 1");
ok(/label="delete account"[\s\S]*?onPress=\{openDeleteModal\}/.test(src.slice(src.indexOf('title="log out"'))) || /onPress=\{openDeleteModal\}>[\s\S]{0,400}delete account/.test(src), 'the "log out" sheet still offers delete account too');
ok(/confirmText\.toLowerCase\(\) !== "delete my account"/.test(src) && /api\.delete\("\/auth\/delete-account"/.test(src), 'the flow still needs "delete my account" and calls DELETE /auth/delete-account');
ok(/still delete/.test(src) && /delete permanently/.test(src), "the button labels the web page quotes are still there (still delete, delete permanently)");

done();
