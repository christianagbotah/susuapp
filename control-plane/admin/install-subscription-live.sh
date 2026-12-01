#!/usr/bin/env bash
# Run in a private root SSH session, not through a recorded remote tool.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && -t 0 && -t 1 ]] || { echo 'Private interactive root SSH session required.' >&2; exit 1; }
cd "$(dirname "${BASH_SOURCE[0]}")/.."
slot=/etc/isusupro-control-plane/credentials/subscription-live.json
dir=$(dirname "$slot")
[[ -d $dir && ! -L $dir && $(stat -c '%u:%a' "$dir") == 0:700 && ! -e $slot && ! -L $slot ]] || { echo 'Protected configuration slot unavailable or already provisioned.' >&2; exit 1; }
echo 'Configure dedicated iSusuPro live credentials for a future controlled test. This does not send payment, OTP, SMS or email.'
read -rs -p 'Hubtel collection Client ID: ' payment_id; printf '\n'
read -rs -p 'Hubtel collection Client Secret: ' payment_secret; printf '\n'
read -rs -p 'Live merchant collection account: ' account; printf '\n'
read -r -p 'Approved Hubtel SMS HTTPS endpoint: ' sms_endpoint
read -rs -p 'Hubtel SMS Client ID: ' sms_id; printf '\n'
read -rs -p 'Hubtel SMS Client Secret: ' sms_secret; printf '\n'
read -r -p 'Approved SMS sender ID: ' sender
read -r -p 'Authorized outgoing email address: ' email
printf '%s\0' "$payment_id" "$payment_secret" "$account" "$sms_endpoint" "$sms_id" "$sms_secret" "$sender" "$email" | node --input-type=module -e '
import {readFileSync,writeFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {validateSubscriptionConfig,LIVE_SUBSCRIPTION_SLOT} from "./src/subscription-credentials.mjs";
try {
 const values=readFileSync(0,"utf8").split("\0");
 if(values.length!==9||values[8]!=="")throw Error();
 const [hubtelClientId,hubtelClientSecret,merchantAccountNumber,smsEndpoint,smsClientId,smsClientSecret,smsSenderId,emailFrom]=values;
 const config={hubtelClientId,hubtelClientSecret,merchantAccountNumber,smsEndpoint,smsClientId,smsClientSecret,smsSenderId,emailFrom,otpKeyHex:randomBytes(32).toString("hex")};
 validateSubscriptionConfig(config,"live");
 writeFileSync(LIVE_SUBSCRIPTION_SLOT,JSON.stringify(config),{flag:"wx",mode:0o600});
 console.log("Dedicated live configuration stored. No payment or messaging enabled; credentials have not been validated remotely.");
}catch{console.error("Configuration rejected or protected slot unavailable; no provider request sent.");process.exitCode=1;}
'
unset payment_id payment_secret account sms_endpoint sms_id sms_secret sender email
