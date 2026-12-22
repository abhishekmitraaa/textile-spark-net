/** Under a state that usePincodeState filled: where it came from, and the credit its two sources ask for. */
export default function PincodeStateNote() {
  return (
    <div className="mt-1.5" role="status">
      <p className="text-xs text-gray-600">We filled in the state from your pincode. Change it if it isn't right.</p>
      <p className="mt-0.5 text-[10px] text-gray-500">Pincodes: India Post via data.gov.in (GODL-India), GeoNames (CC BY 4.0)</p>
    </div>
  );
}
