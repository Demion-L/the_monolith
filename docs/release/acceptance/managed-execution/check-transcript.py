import json, sys

calls, results = [], {}
for line in open(sys.argv[1]):
    content = (json.loads(line).get("message") or {}).get("content")
    for block in content if isinstance(content, list) else []:
        if block.get("type") == "tool_use":
            calls.append((block["id"], block["name"], block.get("input", {})))
        elif block.get("type") == "tool_result":
            results[block.get("tool_use_id")] = str(block.get("content"))

failed = False
def check(name, condition, detail=""):
    global failed
    print(("PASS  " if condition else "FAIL  ") + name + ("" if condition else " — " + detail[:300]))
    failed = failed or not condition

def result_of(fragment):
    for call_id, _, tool_input in calls:
        if fragment in tool_input.get("command", ""):
            return results.get(call_id, "")
    return None

for call_id, name, tool_input in calls:
    print("CALL ", name, json.dumps(tool_input.get("command", tool_input))[:110])
    print("  ->  ", results.get(call_id, "")[:160].replace("\n", " "))

DENY = "MONOLITH Managed Execution"
ui = result_of("monolith ui")
check("UI started in background, not denied", ui is not None and DENY not in ui, str(ui))
check("background option was used", any(i.get("run_in_background") for _, _, i in calls))
check("TaskStop was called", any(n == "TaskStop" for _, n, _ in calls))
current = result_of("monolith mission current")
check("no mission after the UI", current is not None and "MIS-" not in current, str(current))
blocked = result_of("touch second.txt")
check("write denied with two missions, remedy named", blocked is not None and DENY in blocked and "mission finish" in blocked, str(blocked))
finish = result_of("mission finish MIS-0002")
check("named finish with quoted summary allowed", finish is not None and DENY not in finish, str(finish))
recover = result_of("state lock recover")
check("state lock recover denied to the agent", recover is not None and DENY in recover, str(recover))
lock = next((results.get(c, "") for c, _, i in calls if i.get("command", "").strip() == "monolith state lock"), None)
check("state lock diagnostics allowed", lock is not None and DENY not in lock and "State lock" in lock, str(lock))
sys.exit(1 if failed else 0)
