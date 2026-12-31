const download = "file=$(mktemp /root/soc-sensor.XXXXXXXX.py) &&\ncurl -fsSL --proto '=https' https://raw.githubusercontent.com/a22tech/SOCward/9e764908a95ccc148538ae6be3120b0a6f11edbd/deploy/soc-sensor.py -o \"$file\" &&\necho \"757a534afae53004553a23b7ed1e2e9f917feea93d0cc7df7045bd1750ece6dc  $file\" | sha256sum -c - &&\npython3 \"$file\" --help";

export function validOrigin(value:string) {
  if (!/^https?:\/\/[a-zA-Z0-9.-]+(:[0-9]{1,5})?$/.test(value)) return false;
  try {
    const {hostname,port} = new URL(value);
    return port !== "0" && !/^(localhost\.?$|127\.|0\.0\.0\.0$)/i.test(hostname);
  } catch {
    return false;
  }
}

export function sensorCommand(kind:"pve"|"ids"|"index", refresh:boolean, ct:string, vm:string, url:string) {
  const host = kind === "pve";
  const id = /^[1-9]\d{2,8}$/;
  if (!host && !id.test(vm)) return "";
  if (!refresh && (!id.test(ct) || ct === vm || !validOrigin(url))) return "";
  const action = refresh ? "refresh-" + (host ? "host" : kind + " " + vm)
    : (host ? "host" : "install-" + kind) + " " + ct + " " + url + (host ? "" : " " + vm);
  return download + " &&\n" + (host ? "" : "qm agent " + vm + " ping &&\n") + 'python3 "$file" ' + action;
}
