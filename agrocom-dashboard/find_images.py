import urllib.request
import urllib.parse
import json
import time
import re
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

queries = [
    "Epever Tracer 1210AN MPPT charge controller",
    "Delta DT 1218 AGM battery",
    "Solar PV1-F 4mm cable",
    "STP Cat5e outdoor cable shielded",
    "UK5-HESI fuse terminal block",
    "Plastik-71 spray conformal coating",
    "Silica gel packets 50g",
    "Solar panel 50w monocrystalline",
    "120 ohm resistor 0.25w",
    "Automotive inline fuse holder blade",
    "1.5m copper grounding rod and clamp",
    "PV-3 6mm grounding wire yellow green",
    "FBS 10-5 plug in bridge phoenix contact"
]

results = {}

def get_image(query):
    try:
        url = "https://duckduckgo.com/"
        data = urllib.parse.urlencode({"q": query}).encode("utf-8")
        req = urllib.request.Request(url, data=data, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        
        with urllib.request.urlopen(req, context=ctx, timeout=10) as response:
            html = response.read().decode("utf-8")
            
        searchObj = re.search(r'vqd=([\d-]+)\&', html)
        if not searchObj:
            return None
            
        vqd = searchObj.group(1)
        
        headers = {
            "authority": "duckduckgo.com",
            "accept": "application/json, text/javascript, */*; q=0.01",
            "sec-fetch-dest": "empty",
            "x-requested-with": "XMLHttpRequest",
            "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "sec-fetch-site": "same-origin",
            "sec-fetch-mode": "cors",
            "referer": "https://duckduckgo.com/",
            "accept-language": "en-US,en;q=0.9",
        }
        
        params = urllib.parse.urlencode({
            'l': 'us-en',
            'o': 'json',
            'q': query,
            'vqd': vqd,
            'f': ',,,',
            'p': '1',
            'v7exp': 'a'
        })
        
        req = urllib.request.Request('https://duckduckgo.com/i.js?' + params, headers=headers)
        with urllib.request.urlopen(req, context=ctx, timeout=10) as response:
            data = json.loads(response.read().decode("utf-8"))
            if "results" in data and len(data["results"]) > 0:
                return data["results"][0]["image"]
    except Exception as e:
        print(f"Error for {query}: {e}")
    return None

for q in queries:
    img = get_image(q)
    results[q] = img
    time.sleep(1)

print(json.dumps(results, indent=2))
