# Supabase database CA

`supabase-prod-ca-2021.crt` is a public CA certificate, not a credential.
Downloaded over verified HTTPS from Supabase's distribution endpoint:

https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt

Certificate SHA-256 fingerprint:
`80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`

To use this certificate, set `DB_SSL=true` and
`DB_SSL_CA_FILE=certs/supabase-prod-ca-2021.crt` in `backend/.env`.
The backend verifies both the certificate chain and hostname.

Supabase's SSL configuration documentation:
https://supabase.com/docs/guides/platform/ssl-enforcement
