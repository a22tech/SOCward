const download = "file=$(mktemp /root/soc-sensor.XXXXXXXX.py) &&\ncurl -fsSL --proto '=https' https://raw.githubusercontent.com/a22tech/SOCward/12a8df12a04d6c67f27bbea5c68ce38bb5d09689/deploy/soc-sensor.py -o \"$file\" &&\necho \"4c9acb9f50ea635eef8d6e8c361b0aa5d170ea2ae9c5d4e9b6b83ec1b2cb7c3d  $file\" | sha256sum -c - &&\npython3 \"$file\" --help";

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
