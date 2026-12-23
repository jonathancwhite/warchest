import { config } from "zod";

// Zod tries to compile its checks with eval, which the site's security policy blocks. Tell it not to.
config({ jitless: true });
