#!/usr/bin/env python3
"""Summarize lockfile audit output without disclosing package or advisory details."""
import collections
import json
import sys

LEVELS=('info','low','moderate','high','critical')


def counts(engine, data):
    if not isinstance(data, dict) or data.get('error'):
        raise ValueError('Unverified audit response')
    if engine=='npm':
        result=data.get('metadata',{}).get('vulnerabilities',{})
        if not isinstance(result,dict) or any(type(result.get(k)) is not int or result[k]<0 for k in LEVELS):
            raise ValueError('Invalid npm advisory summary')
        if result.get('total')!=sum(result[k] for k in LEVELS):
            raise ValueError('Inconsistent npm advisory totals')
        return {k:result[k] for k in LEVELS}
    if engine!='bun':
        raise ValueError('Unknown audit engine')
    result=collections.Counter()
    for v in data.values():
        if not isinstance(v,list):
            raise ValueError('Invalid Bun advisory response')
        for a in v:
            if not isinstance(a,dict) or a.get('severity') not in LEVELS:
                raise ValueError('Unknown advisory severity')
            result[a['severity']]+=1
    return {k:result[k] for k in LEVELS}


if __name__=='__main__':
    try:
        engine,path=sys.argv[1:]
        with open(path,encoding='utf-8') as source:
            result=counts(engine,json.load(source))
        print('Dependency advisory totals:',json.dumps(result,sort_keys=True))
        if result['high'] or result['critical']:
            raise SystemExit('Commercial dependency acceptance blocked: high or critical advisories remain')
    except (ValueError,OSError,TypeError,AttributeError):
        raise SystemExit('Commercial dependency acceptance blocked: audit output could not be verified') from None
