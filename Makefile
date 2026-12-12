.PHONY: serve verify demo

serve:
	python -m http.server 8080 -d prototype

verify:
	python tools/check.py
