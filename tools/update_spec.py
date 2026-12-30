import json
p="server/static/openapi.json"
spec=json.load(open(p))
base="/api"
spec["paths"][base+"/exits/connect"]={
  "post":{"summary":"Connect two existing rooms",
    "requestBody":{"required":True,"content":{"application/json":{"schema":{"type":"object","required":["sourceRoomId","direction","targetRoomId"],"properties":{
      "sourceRoomId":{"type":"integer"},"direction":{"type":"string"},"targetRoomId":{"type":"integer"},"oneWay":{"type":"boolean"}}}}}},
    "responses":{"200":{"description":"link result"},"400":{"description":"invalid body/self-room/cross-world"},"401":{"description":"unauthorized"},"403":{"description":"forbidden"},"404":{"description":"source or target room not found"},"409":{"description":"source or target slot occupied"}}}},
spec["paths"][base+"/zones"]={
  "get":{"summary":"List zones"},
  "post":{"summary":"Create zone","requestBody":{"required":True,"content":{"application/json":{"schema":{"type":"object","properties":{
    "name":{"type":"string"},"color":{"type":"string"},"min_level":{"type":"integer"},
    "combat_policy":{"type":"string","enum":["free","no_combat","practice"]},"required_faction":{"type":"integer"}}}}}}}
spec["paths"][base+"/zones/{id}"]={
  "get":{"summary":"Get zone"},
  "put":{"summary":"Update zone","requestBody":{"content":{"application/json":{"schema":{"type":"object","properties":{
    "name":{"type":"string"},"color":{"type":"string"},"min_level":{"type":"integer"},
    "combat_policy":{"type":"string","enum":["free","no_combat","practice"]},"required_faction":{"type":"integer"}}}}}}},
  "delete":{"summary":"Delete zone"}
}
spec["paths"][base+"/zones/{id}/rooms"]={
  "get":{"summary":"List zone rooms","parameters":[{"name":"id","in":"path","required":True,"schema":{"type":"string"}}]}
}
open(p,"w").write(json.dumps(spec,indent=2)+"\n")
print(len(spec["paths"]))
