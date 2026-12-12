const script = `(function(){if(!location.hash)return;var d=document.documentElement;d.classList.add("fund-hash-pending");setTimeout(function(){d.classList.remove("fund-hash-pending")},2000)})()`;

export default function HashGuard() {
  return (
    <>
      <style>{`.fund-hash-pending .bf-root{visibility:hidden}`}</style>
      <script dangerouslySetInnerHTML={{ __html: script }} />
    </>
  );
}
