#!/usr/bin/env python3
"""Download the official 3D Pedestrian Network around the ten tiles.

Source: Lands Department / CSDI "3D Pedestrian Network" FeatureServer.
Terms: https://portal.csdi.gov.hk/csdi-webpage/doc/TNC (acknowledge source).
Usage: fetch_ped_network.py <work dir>   -> <work dir>/ped10.json
"""
import json, os, sys, urllib.parse, urllib.request
B = ('https://portal.csdi.gov.hk/server/rest/services/common/'
     'landsd_rcd_1637222018065_52265/FeatureServer/0/query?')
E0, N0 = 835625, 817700
out, off = [], 0
while True:
    q = dict(where='1=1', geometry=f'{E0-400},{N0-920},{E0+2650},{N0+920}', geometryType='esriGeometryEnvelope',
             inSR=2326, outSR=2326, returnZ='true', f='json', resultOffset=off, resultRecordCount=2000,
             orderByFields='OBJECTID', outFields='PedestrianRouteID,FeatureType,Location,CrossingFeature,'
             'StreetNameTC,StreetNameEN,WeatherProof,LevelSource')
    d = json.load(urllib.request.urlopen(B + urllib.parse.urlencode(q), timeout=60))
    out += d['features']; off += len(d['features'])
    if not d.get('exceededTransferLimit') or not d['features']: break
json.dump(out, open(os.path.join(sys.argv[1], 'ped10.json'), 'w'))
print(len(out), 'segments')
