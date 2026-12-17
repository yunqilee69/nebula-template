#!/usr/bin/env bash
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)" || exit 2
REPORT_PATH="${QUALITY_REPORT:-${ROOT_DIR}/target/nebula-quality/quality-report.json}"

usage() {
    cat <<'EOF'
Usage: bash scripts/quality-check.sh [--report PATH]

Builds Java production classes, runs the Java quality plugin, Web ESLint, and
Mobile ESLint independently, then writes one JSON summary. The script preserves
per-tool logs and reports below target/nebula-quality for inspection.
Prerequisites: JDK/Maven, Node, pnpm, npm, and installed web/mobile dependencies.
EOF
}

while (($#)); do
    case "$1" in
        --report)
            if (($# < 2)); then
                echo "--report requires a path" >&2
                exit 2
            fi
            REPORT_PATH="$2"
            shift 2
            ;;
        --help|-h)
            usage
            exit 0
            ;;
        *)
            echo "Unknown argument: $1" >&2
            usage >&2
            exit 2
            ;;
    esac
done

REPORT_ROOT="$ROOT_DIR/target/nebula-quality"
mkdir -p "$REPORT_ROOT" "$(dirname "$REPORT_PATH")" || exit 2
RUN_DIR="$(mktemp -d "$REPORT_ROOT/run.XXXXXX")" || exit 2
RUN_DIR="$(cd "$RUN_DIR" && pwd -P)" || exit 2
case "$RUN_DIR" in
    "$REPORT_ROOT"/run.*) ;;
    *) echo "Refusing unexpected report directory: $RUN_DIR" >&2; exit 2 ;;
esac
mkdir -p "$RUN_DIR/logs" "$RUN_DIR/java-modules" "$RUN_DIR/web" "$RUN_DIR/mobile"

WEB_REPORT="$RUN_DIR/web/eslint.json"
MOBILE_REPORT="$RUN_DIR/mobile/eslint.json"
JAVA_REPORT_DIR="$RUN_DIR/java-modules"

JAVA_DIR="$ROOT_DIR"
VERSION_PROPERTY=revision
BUILD_GOAL=install
if [[ ! -f "$ROOT_DIR/nebula-quality-maven-plugin/pom.xml" ]]; then
    JAVA_DIR="$ROOT_DIR/backend"
    VERSION_PROPERTY=nebula.version
    BUILD_GOAL=compile
fi
VERSION="$(python3 - "$JAVA_DIR/pom.xml" "$VERSION_PROPERTY" <<'PY'
import sys
import xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
namespace = {"m": "http://maven.apache.org/POM/4.0.0"}
print(root.findtext(f"m:properties/m:{sys.argv[2]}", namespaces=namespace) or "")
PY
)"

run_check() {
    local name="$1"
    local working_directory="$2"
    shift 2
    local log_file="$RUN_DIR/logs/${name}.log"

    printf '\n==> %s\n' "$name"
    if [[ ! -d "$working_directory" ]]; then
        printf 'Missing working directory: %s\n' "$working_directory" | tee "$log_file"
        return 2
    fi

    (cd "$working_directory" && "$@") 2>&1 | tee "$log_file"
    return "${PIPESTATUS[0]}"
}

# Install is used here to make the just-built Maven plugin resolvable by its explicit
# aggregator goal. Existing reactor compile failures are recorded, while -fae lets Maven
# build independent modules so the analysis can still report whatever is available.
if run_check java-build "$JAVA_DIR" mvn -B -fae -Dmaven.test.skip=true "$BUILD_GOAL"; then
    JAVA_BUILD_EXIT=0
else
    JAVA_BUILD_EXIT=$?
fi

if [[ -n "$VERSION" ]]; then
    run_check java "$JAVA_DIR" mvn -B \
        -Dnebula.quality.reportDirectory="$JAVA_REPORT_DIR" \
        "cn.cloudomni:nebula-quality-maven-plugin:${VERSION}:check"
    JAVA_SCAN_EXIT=$?
else
    echo "Unable to determine Nebula quality plugin version from $JAVA_DIR/pom.xml" >&2
    JAVA_SCAN_EXIT=2
fi

WEB_EXIT=2
if run_check web-eslint "$ROOT_DIR/web" pnpm run lint --format json --output-file "$WEB_REPORT"; then
    WEB_EXIT=0
else
    WEB_EXIT=$?
fi

MOBILE_EXIT=2
if run_check mobile-eslint "$ROOT_DIR/mobile" npm run lint -- --format json --output-file "$MOBILE_REPORT"; then
    MOBILE_EXIT=0
else
    MOBILE_EXIT=$?
fi

python3 - "$REPORT_PATH" "$RUN_DIR" "$JAVA_BUILD_EXIT" "$JAVA_SCAN_EXIT" "$WEB_EXIT" "$MOBILE_EXIT" <<'PY'
import json
import sys
from pathlib import Path

report_path = Path(sys.argv[1])
run_dir = Path(sys.argv[2])
java_build_exit, java_scan_exit, web_exit, mobile_exit = map(int, sys.argv[3:7])

java_root = run_dir / "java-modules"
java_reports = sorted(java_root.rglob("report.json")) if java_root.exists() else []
modules = []
java_statuses = {"PASS", "VIOLATIONS", "EMPTY", "TOOL_ERROR", "NOT_COMPILED"}


def validate_java_result(name: str, result: object) -> str:
    if not isinstance(result, dict):
        raise ValueError(f"Java report {name} result must be an object")
    if not {"status", "violations"}.issubset(result):
        raise ValueError(f"Java report {name} result is missing required fields")
    status = result.get("status")
    if not isinstance(status, str) or status not in java_statuses:
        raise ValueError(f"Java report {name} result must include a known status")
    violations = result.get("violations")
    if not isinstance(violations, list):
        raise ValueError(f"Java report {name} result must include a violations array")
    for index, violation in enumerate(violations):
        if not isinstance(violation, dict):
            raise ValueError(f"Java report {name} violation {index} must be an object")
        if (
            not isinstance(violation.get("rule"), str)
            or not violation.get("rule")
            or not isinstance(violation.get("file"), str)
            or not isinstance(violation.get("message"), str)
        ):
            raise ValueError(f"Java report {name} violation {index} must include rule, file, and message strings")
        line = violation.get("line")
        if not isinstance(line, int) or isinstance(line, bool) or line < 0:
            raise ValueError(f"Java report {name} violation {index} must include a non-negative integer line")
    if (status == "VIOLATIONS") != bool(violations):
        raise ValueError(f"Java report {name} status must agree with its violations")
    error = result.get("error")
    if status in {"TOOL_ERROR", "NOT_COMPILED"}:
        if not isinstance(error, str) or not error:
            raise ValueError(f"Java report {name} error status must include an error message")
    elif error is not None:
        raise ValueError(f"Java report {name} non-error status cannot include an error message")
    return status


def parse_java_report(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Java report must be a JSON object")
    if not {"schemaVersion", "status", "controller", "source"}.issubset(data):
        raise ValueError("Java report is missing required fields")
    version = data.get("schemaVersion")
    if not isinstance(version, int) or isinstance(version, bool) or version != 1:
        raise ValueError("Java report schemaVersion must be 1")
    controller_status = validate_java_result("controller", data.get("controller"))
    source_status = validate_java_result("source", data.get("source"))
    status = data.get("status")
    if not isinstance(status, str) or status not in java_statuses:
        raise ValueError("Java report must include a known module status")

    nested_statuses = (controller_status, source_status)
    expected_status = next(
        (value for value in nested_statuses if value in {"TOOL_ERROR", "NOT_COMPILED"}),
        None,
    )
    if expected_status is None:
        if "VIOLATIONS" in nested_statuses:
            expected_status = "VIOLATIONS"
        elif all(value == "EMPTY" for value in nested_statuses):
            expected_status = "EMPTY"
        else:
            expected_status = "PASS"
    if status != expected_status:
        raise ValueError("Java report module status must agree with controller and source results")
    return {
        "schemaVersion": version,
        "status": status,
        "controller": data["controller"],
        "source": data["source"],
    }


for path in java_reports:
    try:
        data = parse_java_report(path)
        modules.append({"module": path.parent.name, **data, "report": str(path)})
    except (OSError, ValueError) as error:
        modules.append({"module": path.parent.name, "status": "INVALID_REPORT", "error": str(error), "report": str(path)})

java_has_violations = any(module.get("status") == "VIOLATIONS" for module in modules)
java_has_tool_error = java_build_exit != 0 or not modules or any(
    module.get("status") in {"TOOL_ERROR", "NOT_COMPILED", "INVALID_REPORT"}
    or module.get("status") not in {"PASS", "VIOLATIONS", "EMPTY"}
    for module in modules
) or (java_scan_exit != 0 and not java_has_violations)
java_status = "tool-error" if java_has_tool_error else "failed" if java_has_violations else "passed"
java_violations = [
    {"module": module["module"], **violation}
    for module in modules
    for section in ("controller", "source")
    for violation in module.get(section, {}).get("violations", [])
]


def eslint_result(tool_name: str, report_directory: str, exit_code: int) -> dict:
    path = run_dir / report_directory / "eslint.json"
    if not path.is_file():
        return {"tool": tool_name, "status": "tool-error", "exitCode": exit_code, "error": "ESLint JSON report was not produced", "report": str(path)}
    try:
        results = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(results, list):
            raise ValueError("ESLint report must be a JSON array")
        for index, item in enumerate(results):
            if not isinstance(item, dict):
                raise ValueError(f"ESLint report entry {index} must be an object")
            if not isinstance(item.get("filePath"), str):
                raise ValueError(f"ESLint report entry {index} must include a string filePath")
            for count_field in ("errorCount", "warningCount"):
                count = item.get(count_field)
                if not isinstance(count, int) or isinstance(count, bool) or count < 0:
                    raise ValueError(f"ESLint report entry {index} must include a non-negative integer {count_field}")
            messages = item.get("messages")
            if not isinstance(messages, list) or any(not isinstance(message, dict) for message in messages):
                raise ValueError(f"ESLint report entry {index} must include an array of message objects")
            for message_index, message in enumerate(messages):
                severity = message.get("severity")
                if (
                    not isinstance(severity, int)
                    or isinstance(severity, bool)
                    or severity not in (0, 1, 2)
                    or not isinstance(message.get("message"), str)
                ):
                    raise ValueError(
                        f"ESLint report entry {index} message {message_index} must include severity and message"
                    )
    except (OSError, json.JSONDecodeError) as error:
        return {"tool": tool_name, "status": "tool-error", "exitCode": exit_code, "error": str(error), "report": str(path)}
    except ValueError as error:
        return {"tool": tool_name, "status": "tool-error", "exitCode": exit_code, "error": str(error), "report": str(path)}
    errors = sum(item.get("errorCount", 0) for item in results)
    warnings = sum(item.get("warningCount", 0) for item in results)
    # 只有 error 或工具非零退出会使该端失败；warning（如移动端 no-console）仅记录在报告中。
    if exit_code == 2:
        status = "tool-error"
    elif exit_code != 0 or errors:
        status = "failed"
    else:
        status = "passed"
    violations = [
        {"file": item["filePath"], "line": message.get("line"),
         "rule": message.get("ruleId"), "severity": message["severity"],
         "message": message["message"]}
        for item in results for message in item.get("messages", [])
    ]
    return {"tool": tool_name, "status": status, "exitCode": exit_code, "errors": errors,
            "warnings": warnings, "violations": violations, "report": str(path)}

checks = [
    {"tool": "java", "status": java_status, "buildExitCode": java_build_exit, "scanExitCode": java_scan_exit, "modules": modules, "violations": java_violations, "reportDirectory": str(java_root)},
    eslint_result("web-eslint", "web", web_exit),
    eslint_result("mobile-eslint", "mobile", mobile_exit),
]
payload = {"schemaVersion": 1, "runDirectory": str(run_dir), "checks": checks}
report_path.parent.mkdir(parents=True, exist_ok=True)
report_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

print(f"\nQuality summary: {report_path}")
for check in checks:
    print(f"  {check['tool']}: {check['status']}")
    for violation in check.get("violations", []):
        location = violation.get("file", "")
        line = violation.get("line", 0)
        if line:
            location += f":{line}"
        print(f"    {violation.get('rule', 'RULE')} {location} - {violation.get('message', '')}")
sys.exit(1 if any(check["status"] != "passed" for check in checks) else 0)
PY
