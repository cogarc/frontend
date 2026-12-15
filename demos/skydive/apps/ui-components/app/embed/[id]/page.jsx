import {notFound} from "next/navigation";
import Embed from "./view";
import {hostOrigin,validInstance} from "../../../security.mjs";
export const dynamic="force-dynamic";
const components=new Set(["order-list","order-list-compact","order-details","shipment-tracker","spending-chart","product-card","customer-profile","product-comparison"]);
export default async function Component({params,searchParams}) {
  const {id}=await params;
  if(!components.has(id)) notFound();
  const {instanceId}=await searchParams;
  if(!validInstance(instanceId)||hostOrigin()==="'none'") return <main role="alert">Open this component from CogArc chat.</main>;
  return <Embed id={id} instanceId={instanceId} origin={hostOrigin()}/>;
}
