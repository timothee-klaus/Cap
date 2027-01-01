import * as webpush from 'web-push'
import { writeFileSync } from 'node:fs'
import process from 'node:process'

// Never print a private key or overwrite an existing installation's key pair.
const keys = webpush.generateVAPIDKeys()
writeFileSync(
  '.env.push.local',
  `PUSH_VAPID_PUBLIC_KEY=${keys.publicKey}\nPUSH_VAPID_PRIVATE_KEY=${keys.privateKey}\n`,
  { flag: 'wx', mode: 0o600 },
)
process.stdout.write('Paire VAPID enregistrée dans .env.push.local (fichier ignoré par Git).\n')
