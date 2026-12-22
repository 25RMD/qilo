/* Cross-check against the XMSS authors' own code (github.com/XMSS/xmss-reference, RFC 8391).
 *   gen  > vectors.json                 : key from a fixed seed, 1,023 signatures. The reference signer wipes its key
 *                                         just before the last leaf, so that one signature is void even for itself
 *   open <pk hex> <msg hex> <sig hex>   : asks the reference to accept a signature made by this project
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "xmss.h"
#include "params.h"
#include "xmss_core.h"
/* Fixed test key: stands in for the reference randombytes.c. */
void randombytes(unsigned char *x, unsigned long long n) { for (unsigned long long i = 0; i < n; i++) x[i] = (unsigned char)(i * 7 + 3); }
static void hex(const unsigned char *b, size_t n) { for (size_t i = 0; i < n; i++) printf("%02x", b[i]); }
static size_t un(const char *s, unsigned char *o) { size_t n = strlen(s) / 2; for (size_t i = 0; i < n; i++) { unsigned v; sscanf(s + 2 * i, "%2x", &v); o[i] = (unsigned char)v; } return n; }
int main(int argc, char **argv) {
    xmss_params p; uint32_t oid = 0;
    if (xmss_str_to_oid(&oid, "XMSS-SHA2_10_256") || xmss_parse_oid(&p, oid)) return 2;
    if (argc == 5 && !strcmp(argv[1], "open")) {
        static unsigned char pk[128], sm[4096], m[4096]; unsigned long long ml;
        size_t pn = un(argv[2], pk), sn = un(argv[4], sm), mn = un(argv[3], sm + sn);
        if (pn != XMSS_OID_LEN + p.pk_bytes || sn != p.sig_bytes) return 3;
        int r = xmss_sign_open(m, &ml, sm, sn + mn, pk);
        printf("%s\n", r == 0 && ml == mn ? "accepted" : "rejected"); return r != 0;
    }
    unsigned char pk[128], *sk = malloc(p.sk_bytes + XMSS_OID_LEN), *sm = malloc(p.sig_bytes + 64), msg[32];
    if (xmss_keypair(pk, sk, oid)) return 4;
    int first = 1;
    printf("{\"source\":\"github.com/XMSS/xmss-reference\",\"oid\":%u,\"publicKey\":\"", oid); hex(pk, 4 + p.pk_bytes); printf("\",\"vectors\":[");
    for (int i = 0; i < 1023; i++) {
        unsigned long long sl;
        for (int k = 0; k < 32; k++) msg[k] = (unsigned char)(i * 31 + k * 5 + (i >> 8));
        if (xmss_sign(sk, sm, &sl, msg, 32)) { fprintf(stderr, "sign failed at %d\n", i); return 5; }
        printf("%s{\"index\":%d,\"message\":\"", first ? "" : ",", i); hex(msg, 32); printf("\",\"signature\":\""); hex(sm, p.sig_bytes); printf("\"}"); first = 0;
    }
    printf("]}\n"); return 0;
}
