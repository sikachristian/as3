package {
 public dynamic class Error {
  public function Error(message:String="",id:int=0) {}
  public var message:String;
  public var name:String;
  public function get errorID():int {throw "native";}
 }
}
