using System;
using System.Security.Cryptography;

// Keep the existing per-user DPAPI format. The only argument selects the
// operation. Payloads use redirected pipes, never arguments, files or logs.
internal static class SessionProtection {
    static int Main(string[] args) {
        if (args.Length != 1 || !Console.IsInputRedirected || !Console.IsOutputRedirected) return 2;
        byte[] input = null, output = null;
        try {
            string line = Console.ReadLine();
            if (String.IsNullOrEmpty(line) || line.Length > 131072) return 2;
            input = Convert.FromBase64String(line);
            switch (args[0]) {
                case "Protect":
                    output = ProtectedData.Protect(input, null, DataProtectionScope.CurrentUser);
                    break;
                case "Unprotect":
                    output = ProtectedData.Unprotect(input, null, DataProtectionScope.CurrentUser);
                    break;
                default: return 2;
            }
            Console.Write(Convert.ToBase64String(output));
            return 0;
        } catch (Exception) {
            return 1;
        } finally {
            if (input != null) Array.Clear(input, 0, input.Length);
            if (output != null) Array.Clear(output, 0, output.Length);
        }
    }
}
