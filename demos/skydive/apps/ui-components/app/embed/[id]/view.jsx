"use client";
import {useEffect,useState} from "react";

const channel="cogarc-skydive";
const labels={"order-list":"Recent orders","order-list-compact":"Compact order list","order-details":"Order details","shipment-tracker":"Shipment tracker","spending-chart":"Spending by month","product-card":"Product details","customer-profile":"Customer profile","product-comparison":"Product comparison"};
const dollars=(n,currency="USD")=>new Intl.NumberFormat("en-US",{style:"currency",currency}).format(n);
const string=x=>typeof x==="string" && x.length<=3000;
const number=x=>Number.isFinite(x);
const order=o=>o&&string(o.orderId)&&string(o.productId)&&string(o.productName)&&number(o.amount)&&string(o.status)&&string(o.orderedOn);
const product=p=>p&&string(p.productId)&&string(p.name)&&number(p.price)&&string(p.description);
const array=(xs,check)=>Array.isArray(xs)&&xs.length<=100&&xs.every(check);
function valid(id,p){
  if(!p||typeof p!=="object") return false;
  switch(id){
    case "order-list":
    case "order-list-compact": return array(p.orders,order);
    case "order-details": return order(p);
    case "shipment-tracker": return string(p.orderId)&&string(p.status)&&(p.carrier==null||string(p.carrier))&&(p.estimatedDelivery==null||string(p.estimatedDelivery))&&(p.steps===undefined||array(p.steps,s=>s&&string(s.label)&&typeof s.complete==="boolean"));
    case "spending-chart": return array(p.months,m=>m&&string(m.month)&&number(m.total)&&m.total>=0)&&number(p.total)&&p.currency==="USD";
    case "product-card": return product(p);
    case "customer-profile": return string(p.customerId)&&string(p.name)&&string(p.email);
    case "product-comparison":return array(p.products,product);
    default:return false;
  }
}
export default function Embed({id,instanceId,origin}){
  const [props,setProps]=useState(null);
  const [error,setError]=useState(false);
  const [sort,setSort]=useState("recent");
  useEffect(()=>{
    if(window.parent===window){queueMicrotask(()=>setError(true));return;}
    const ready=()=>window.parent.postMessage({channel,type:"READY",instanceId},origin);
    const listener=({source,origin:eventOrigin,data})=>{
      if(source!==window.parent||eventOrigin!==origin||data?.channel!==channel||data?.type!=="DATA"||data.instanceId!==instanceId)return;
      clearInterval(timer);
      if(!valid(id,data.props)){setError(true);return;}
      setError(false);setProps(data.props);
    };
    window.addEventListener("message",listener);
    const timer=setInterval(ready,650);
    const limit=setTimeout(()=>{clearInterval(timer);},13000);
    ready();
    return()=>{clearInterval(timer);clearTimeout(limit);window.removeEventListener("message",listener);};
  },[id,instanceId,origin]);
  const send=(type,detail={})=>window.parent.postMessage({channel,type,instanceId,...detail},origin);
  const action=(action,ids={})=>send("ACTION",{action,...ids});
  const rows=props?.orders;
  const orders=rows&&(sort==="expensive"?[...rows].sort((a,b)=>b.amount-a.amount):sort==="cheapest"?[...rows].sort((a,b)=>a.amount-b.amount):rows);
  useEffect(()=>{
    if(!props)return;
    const report=()=>window.parent.postMessage({channel,type:"RENDERED",instanceId,height:Math.ceil(document.querySelector("main").getBoundingClientRect().height)},origin);
    const frame=requestAnimationFrame(report);
    const observer=new ResizeObserver(report);observer.observe(document.querySelector("main"));
    return()=>{cancelAnimationFrame(frame);observer.disconnect();};
  },[props,origin,instanceId]);
  useEffect(()=>{
    if(!props?.orders)return;
    const list=sort==="expensive"?[...props.orders].sort((a,b)=>b.amount-a.amount):sort==="cheapest"?[...props.orders].sort((a,b)=>a.amount-b.amount):props.orders;
    window.parent.postMessage({channel,type:"VISIBLE_ORDERS",instanceId,orderIds:list.map(o=>o.orderId)},origin);
  },[props,sort,instanceId,origin]);

  useEffect(()=>{
    if(!props)return;
    let previous;
    function reportSelection(){
      const match=window.getSelection()?.toString().trim().match(/^#?(\d{5})$/);
      const orderId=match?.[1];
      if(orderId===previous)return;
      previous=orderId;
      if(orderId&&(props.orderId===orderId||props.orders?.some(o=>o.orderId===orderId))){
        window.parent.postMessage({channel,type:"SELECT_ORDER",instanceId,orderId},origin);
      }
    }
    // Native touch text handles do not reliably emit pointerup on the component.
    document.addEventListener("selectionchange",reportSelection);
    return()=>document.removeEventListener("selectionchange",reportSelection);
  },[props,instanceId,origin]);

  return <main>
    <h1>{labels[id]}</h1>
    {error?<p role="alert">The chat host has not supplied valid component data.</p>:!props?<p role="status">Waiting for component data…</p>:
      orders?<><label>Sort orders <select value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">Recent first</option><option value="expensive">Highest amount</option><option value="cheapest">Lowest amount</option></select></label>{orders.length?
        <div className="scroll"><table><thead><tr><th scope="col">Order</th><th scope="col">Product</th>{id!=="order-list-compact"&&<th scope="col">Amount</th>}<th scope="col">Status</th><th scope="col">Action</th></tr></thead>
        <tbody>{orders.map(o=><tr key={o.orderId}><td>#{o.orderId}</td><td>{o.productName}</td>{id!=="order-list-compact"&&<td>{dollars(o.amount)}</td>}<td>{o.status.replaceAll("_"," ").toLowerCase()}</td><td><button aria-label={"View order "+o.orderId} onClick={()=>action("VIEW_ORDER",{orderId:o.orderId})}>Details</button></td></tr>)}</tbody></table></div>:<p>No matching orders.</p>}</>:
      id==="order-details"?<><p>Order #{props.orderId} · {props.productName}</p><p>{dollars(props.amount)} · {props.status.replaceAll("_"," ")} · {props.orderedOn}</p><div className="actions"><button onClick={()=>action("TRACK_ORDER",{orderId:props.orderId})}>Track shipment</button><button onClick={()=>action("VIEW_PRODUCT",{productId:props.productId})}>View product</button></div></>:
      id==="shipment-tracker"?<><p>Order #{props.orderId} · {props.status.replaceAll("_"," ")}</p><p>Carrier: {props.carrier||"Not assigned"} · Expected delivery: {props.estimatedDelivery||"Not available"}</p>{props.steps?.length>0&&<ol>{props.steps.map(({label,complete},i)=><li key={i}>{label} <small>({complete?"complete":"pending"})</small></li>)}</ol>}<div className="actions"><button onClick={()=>action("VIEW_ORDER",{orderId:props.orderId})}>View order</button><button onClick={()=>action("REFRESH_TRACKING",{orderId:props.orderId})}>Refresh tracking</button></div></>:
      id==="spending-chart"?<><p>Total: <strong>{dollars(props.total,props.currency)}</strong></p>{props.months.length?<ul className="chart" aria-label="Monthly spending">{props.months.map(({month,total})=><li key={month}><span>{month}</span><meter aria-label={month} min={0} max={Math.max(1,...props.months.map(x=>x.total))} value={total}/><strong>{dollars(total,props.currency)}</strong></li>)}</ul>:<p>No spending recorded.</p>}</>:
      id==="product-card"?<><h2>{props.name}</h2><p>{dollars(props.price)}</p><p>{props.description}</p></>:
      id==="customer-profile"?<dl><dt>Name</dt><dd>{props.name}</dd><dt>Customer ID</dt><dd>{props.customerId}</dd><dt>Email</dt><dd>{props.email}</dd></dl>:
      props.products.length?<ul>{props.products.map(p=><li key={p.productId}><strong>{p.name}</strong> · {dollars(p.price)} <button onClick={()=>action("VIEW_PRODUCT",{productId:p.productId})}>View product</button><p>{p.description}</p></li>)}</ul>:<p>No matching products.</p>}
  </main>;
}
