#!/usr/bin/env bash
# Live smoke test of the connector's newer tools, from Cloud Shell. Prints short results only.
K=$(gcloud secrets versions access latest --secret=ans-mcp-key --project=apa-gmail-mcp)
U="https://ans-mcp-528939714679.europe-west2.run.app/mcp/$K"
call() {
  curl -s -X POST "$U" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":$2}}" \
    | sed -n 's/^data: //p' | python3 -c 'import sys,json
d=json.loads(sys.stdin.read() or "{}"); r=d.get("result",{}); t=(r.get("content") or [{}])[0].get("text","")
print(("ERROR " if r.get("isError") else "OK    ")+t.replace("\n"," ")[:150])'
}
echo "tools: $(curl -s -X POST "$U" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | grep -o '"name":"[a-z_]*"' | wc -l)"
echo -n "plan catalogue:  "; call plan_api '{"method":"GET","path":"/api/automation/catalogue?priceKey=winchesterFounders"}'
echo -n "plan list:       "; call plan_api '{"method":"GET","path":"/api/automation/plans"}'
echo -n "alfred snapshot: "; call alfred_latest_snapshot '{"key":"competitors"}'
echo -n "rival pabau:     "; call rival_fetch '{"url":"https://booking.pabau.com/winchester-medical-aesthetics"}'
echo -n "rival dr v:      "; call rival_fetch '{"url":"https://booking.pabau.com/dr-victoria-cosmetic-dermatology-clinic"}'
echo -n "rival jessica:   "; call rival_fetch '{"url":"https://portal.aestheticnursesoftware.com/book-online/7295"}'
