/** Usage: npm run hash-password -- "my password"  → prints the value for ADMIN_PASSWORD_HASH */
import { hashPassword } from "../src/lib/password";

const pw = process.argv[2];
if (!pw || pw.length < 8) {
  console.error('Usage: npm run hash-password -- "your-password"  (min 8 characters)');
  process.exit(1);
}
console.log(hashPassword(pw));
