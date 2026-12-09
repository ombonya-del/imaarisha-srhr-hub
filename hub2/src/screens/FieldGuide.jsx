// ── 📘 Field Guide — "Changing the SRHR Conversation", live inside the hub ──
// The guide itself is a static, offline-ready page at /field-guide/ (it also opens
// on its own for SRHR orgs outside the hub). Here it fills the space between the
// hub's top bar and bottom nav, so it reads as part of the hub.
export default function FieldGuide({ top = 0, bottom = 0 }) {
  return (
    <div style={{ position:'fixed', left:0, right:0, top, bottom, zIndex:5, background:'#F6F1E7' }}>
      <iframe src="/field-guide/" title="Changing the SRHR Conversation — A Field Guide for SRHR Orgs"
        style={{ width:'100%', height:'100%', border:0, display:'block' }} allow="clipboard-write"/>
    </div>
  )
}
