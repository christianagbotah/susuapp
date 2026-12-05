#!/bin/sh
# Legacy packaged database runtime is intentionally not supported.
printf '%s\n' 'Use the verified iSusuPro deployment procedure with a separately provisioned database and supervised API/web services.' >&2
exit 1
