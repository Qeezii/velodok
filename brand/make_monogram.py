import base64
from pathlib import Path

font = Path("prototype/fonts/onest-cyr.woff2").read_bytes()
b64 = base64.b64encode(font).decode("ascii")

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <style>
    @font-face {{
      font-family: OnestIcon;
      src: url(data:font/woff2;base64,{b64}) format("woff2");
      font-weight: 800;
    }}
    text {{ font-family: OnestIcon, Arial, sans-serif; font-weight: 800; }}
  </style>
  <rect width="512" height="512" rx="112" fill="#101418"/>
  <text x="256" y="346" text-anchor="middle" font-size="268" letter-spacing="2" fill="#c6f24e">вд</text>
</svg>
'''

Path("brand/monogram.svg").write_text(svg, encoding="utf-8")
print("written", len(svg))
