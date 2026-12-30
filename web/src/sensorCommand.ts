const download = "file=$(mktemp /root/soc-sensor.XXXXXXXX.py) &&\ncurl -fsSL --proto '=https' https://raw.githubusercontent.com/a22tech/SOCward/8679ff2d9d0f0acf3d8074e1cea8ce285003f25c/deploy/soc-sensor.py -o \"$file\" &&\necho \"d23e9c882340a95ce2aeba4c0972541bcd67acc720b83250fcd77ad8ddfb3ffd  $file\" | sha256sum -c - &&\npython3 \"$file\" --help";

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
