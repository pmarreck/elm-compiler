#!/usr/bin/env bash
# Breaks the bridge on purpose, one way at a time, and requires each broken
# copy to fail the differential test or the conformance test. A mutant that
# both pass means a test is missing; one that no longer applies means the
# code moved and this list needs updating.
# Usage: ./mutants.sh EXACT128_E8.wasm EXACT128_E12.wasm
# Needs node and luajit. Each mutant runs in its own temporary copy.
set -u
[[ $# -eq 2 ]] || { echo "usage: $0 EXACT128_E8.wasm EXACT128_E12.wasm" >&2; exit 2; }
e8=$(realpath "$1") e12=$(realpath "$2")
src=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/exact-mutants.XXXXXX")
trap 'rm -rf "$work"' EXIT
escaped=0 stale=0

run() {
	local name=$1 profile=$2 file=$3 old=$4 new=$5
	local dir="$work/$name" mod=$e8 bits=8
	[[ $profile == e12 ]] && { mod=$e12; bits=12; }
	mkdir -p "$dir"
	cp "$src"/exact-bridge.mjs "$src"/fast.mjs "$src"/differential.mjs "$src"/test.mjs "$dir"/
	if ! OLD="$old" NEW="$new" FILE="$dir/$file" luajit -e '
		local f = io.open(os.getenv("FILE")); local s = f:read("*a"); f:close()
		local o, n = os.getenv("OLD"), os.getenv("NEW")
		local a, b = s:find(o, 1, true)
		if not a or s:find(o, b + 1, true) then os.exit(3) end
		f = io.open(os.getenv("FILE"), "w"); f:write(s:sub(1, a - 1) .. n .. s:sub(b + 1)); f:close()'; then
		printf '%-22s NOT APPLIED (the text is gone or not unique)\n' "$name"
		stale=$((stale + 1))
		return
	fi
	local d t
	d=$(cd "$dir" && timeout 300 node --max-old-space-size=512 differential.mjs "$mod" 3000 1 2>&1 | tail -n 1)
	t=$(cd "$dir" && timeout 300 node --max-old-space-size=512 test.mjs "$mod" "$bits" 2>&1 | tail -n 1)
	local dc=no tc=no
	[[ $d =~ \ 0\ differences ]] || dc=yes
	[[ $t =~ ([0-9]+)/([0-9]+)\ checks\ passed && ${BASH_REMATCH[1]} == "${BASH_REMATCH[2]}" ]] || tc=yes
	if [[ $dc == no && $tc == no ]]; then
		printf '%-22s %-4s ESCAPED both tests\n' "$name" "$profile"
		escaped=$((escaped + 1))
	else
		printf '%-22s %-4s caught (differential: %s, conformance: %s)\n' "$name" "$profile" "$dc" "$tc"
	fi
}

# Arithmetic and the fit rule (fast.mjs).
run no-gcd e8 fast.mjs 'if (g !== 1) { n /= g; d /= g; }' ''
run exp-max-plus-1 e8 fast.mjs 'e <= L.expMax' 'e <= L.expMax + 1'
run payload-plus-1 e12 fast.mjs 'middle(bitLen(d)) <= L.payload' 'middle(bitLen(d)) <= L.payload + 1'
run compare-bound e8 fast.mjs 'if (la <= lb - 2) m = -1;' 'if (la <= lb - 1) m = -1;'
run mul-no-cancel e8 fast.mjs 'const g2 = bn === 1 || ad === 1 ? 1 : gcd(bn, ad);' 'const g2 = 1;'
run float-bias e8 fast.mjs 'field - 1075' 'field - 1074'
run tofloat-no-guard e12 fast.mjs 'if (a.e > 960 || a.e < -960) return null;' ''
run narrow-54-bits e8 fast.mjs '(v.n1 >>> 21) === 0 && (v.d1 >>> 21) === 0' '(v.n1 >>> 22) === 0 && (v.d1 >>> 22) === 0'
run add-skip-safe e8 fast.mjs 'if (!safe(num)) return false;' ''
run sub-loses-flip e8 fast.mjs 'bneg = (b.s === 1) !== flip' 'bneg = b.s === 1'
run stale-result e8 fast.mjs 'if (y === 0) return set(aneg, x, ad, a.e);' 'if (y === 0) return true;'
# Building and copying records (exact-bridge.mjs).
run encode-sign e8 exact-bridge.mjs 's: R.neg ? 1 : 0 }' 's: 0 }'
run encode-high-word e8 exact-bridge.mjs 'n1: n < TWO32 ? 0 : Math.floor(n / TWO32)' 'n1: 0'
run get-word-order e8 exact-bridge.mjs 'd0: m[k + 4], d1: m[k + 5]' 'd0: m[k + 5], d1: m[k + 4]'
run equal-skips-d1 e8 exact-bridge.mjs '&& a.d0 === b.d0 && a.d1 === b.d1' '&& a.d0 === b.d0'
# Noticing memory growth (exact-bridge.mjs).
run never-rebuild e8 exact-bridge.mjs 'if (i32 === null || i32.length === 0) {' 'if (i32 === null) {'
run put-skips-rebuild e8 exact-bridge.mjs $'const put = (off, v) => {\n\t\trefresh();' 'const put = (off, v) => {'
run get-skips-rebuild e8 exact-bridge.mjs $'const get = (off) => {\n\t\trefresh();' 'const get = (off) => {'

echo "escaped: $escaped, not applied: $stale"
[[ $escaped -eq 0 && $stale -eq 0 ]]
