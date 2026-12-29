import {networkTabs,securityTabs,healthTabs,sectionLink} from "./sections";

export function SectionTabs({section,active}:{section:string;active:string}){
  const tabs=section==="network"?networkTabs:section==="security"?securityTabs:section==="health"?healthTabs:null;
  if(!tabs)return null;
  return <nav className="section-tabs" aria-label={section+" pages"}>
    {tabs.map(([key,label])=><a key={key} href={sectionLink(key)} aria-current={key===active?"page":undefined}>{label}</a>)}
  </nav>;
}
