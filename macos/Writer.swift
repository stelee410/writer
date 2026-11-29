import Cocoa
import WebKit
import UniformTypeIdentifiers

final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandler, NSWindowDelegate, WKUIDelegate {
 var window:NSWindow!; var web:WKWebView!; var process:Process?; var attempts=0
 let recorder=Recorder(); let hud=RecordingHUD(); var recordItem:NSMenuItem!
 func applicationDidFinishLaunching(_ notification: Notification) {
  let menu=NSMenu();let item=NSMenuItem();menu.addItem(item);let appMenu=NSMenu();appMenu.addItem(withTitle:"退出 Writer",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q");item.submenu=appMenu
  let recMenuItem=NSMenuItem();menu.addItem(recMenuItem);let recMenu=NSMenu(title:"录屏");recordItem=NSMenuItem(title:"开始录屏",action:#selector(toggleRecording),keyEquivalent:"r");recordItem.keyEquivalentModifierMask=[.command,.shift];recordItem.target=self;recMenu.addItem(recordItem);recMenuItem.submenu=recMenu
  let editItem=NSMenuItem();menu.addItem(editItem);let edit=NSMenu(title:"编辑");edit.addItem(withTitle:"撤销",action:Selector(("undo:")),keyEquivalent:"z");edit.addItem(withTitle:"剪切",action:#selector(NSText.cut(_:)),keyEquivalent:"x");edit.addItem(withTitle:"拷贝",action:#selector(NSText.copy(_:)),keyEquivalent:"c");edit.addItem(withTitle:"粘贴",action:#selector(NSText.paste(_:)),keyEquivalent:"v");edit.addItem(withTitle:"全选",action:#selector(NSText.selectAll(_:)),keyEquivalent:"a");editItem.submenu=edit
  NSApp.mainMenu=menu
  hud.onStop={[weak self] in self?.toggleRecording()}
  recorder.onStopped={[weak self] error in self?.recordingEnded(url:nil,error:error)}
  let config=WKWebViewConfiguration();config.userContentController.add(self,name:"native");config.preferences.javaScriptCanOpenWindowsAutomatically=false;config.mediaTypesRequiringUserActionForPlayback=[]
  web=WKWebView(frame:.zero,configuration:config);web.uiDelegate=self
  window=NSWindow(contentRect:NSRect(x:0,y:0,width:1268,height:794),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false);window.title="Writer";window.contentView=web;window.delegate=self;window.collectionBehavior = .fullScreenPrimary;window.center();window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
  web.loadHTMLString("<body style='background:#dfdbd9;color:#2b2a29;font:300 22px 'Avenir Next';letter-spacing:.3em;text-align:center;padding-top:30vh'>writer<br><small>正在准备纸张……</small></body>",baseURL:nil)
  do {
   let resources=Bundle.main.resourceURL!;let data=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Writer/manuscripts")
   try FileManager.default.createDirectory(at:data,withIntermediateDirectories:true)
   let p=Process();p.executableURL=resources.appendingPathComponent("node");p.arguments=[resources.appendingPathComponent("writer/server.mjs").path];var env=ProcessInfo.processInfo.environment;env["WRITER_DATA_DIR"]=data.path;env["PATH"]="/usr/bin:/bin:/usr/sbin:/sbin";p.environment=env;p.standardOutput=FileHandle.nullDevice;p.standardError=FileHandle.nullDevice;try p.run();process=p;waitForServer()
  }catch{showError(error.localizedDescription)}
 }
 func waitForServer(){let url=URL(string:"http://127.0.0.1:4318/api/draft")!;URLSession.shared.dataTask(with:url){data,response,error in DispatchQueue.main.async{if let r=response as? HTTPURLResponse,r.statusCode==200,self.process?.isRunning==true{self.web.load(URLRequest(url:URL(string:"http://127.0.0.1:4318/")!))}else if self.attempts<40{self.attempts+=1;DispatchQueue.main.asyncAfter(deadline:.now()+0.25){self.waitForServer()}}else{self.showError("无法启动写作服务，请检查端口4318是否已被占用。")}}}.resume()}
 func showError(_ message:String){let a=NSAlert();a.messageText="Writer 启动失败";a.informativeText=message;a.runModal()}
 func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage){if let d=message.body as? [String:Any],d["action"] as? String=="openFolder",let path=d["path"] as? String{openFolder(path);return};if let d=message.body as? [String:Any],d["action"] as? String=="export",let name=d["name"] as? String,let text=d["text"] as? String{exportText(name:name,text:text);return};if let value=message.body as? String{if value=="fullscreen" && !window.styleMask.contains(.fullScreen){window.toggleFullScreen(nil)}else if value=="exit" && window.styleMask.contains(.fullScreen){window.toggleFullScreen(nil)}else if value=="chooseFolder"{chooseFolder()}else if value=="record"{toggleRecording()}}}
 func exportText(name:String,text:String){let panel=NSSavePanel();panel.nameFieldStringValue=name;panel.canCreateDirectories=true;panel.message="导出这张稿纸";panel.beginSheetModal(for:window){response in guard response == .OK,let url=panel.url else{return};var note="已导出到 "+url.lastPathComponent;do{try text.write(to:url,atomically:true,encoding:.utf8)}catch{note="导出失败："+error.localizedDescription};if let data=try? JSONSerialization.data(withJSONObject:[note]),let json=String(data:data,encoding:.utf8){self.web.evaluateJavaScript("window.exported&&window.exported(\(json)[0])",completionHandler:nil)}}}
 func chooseFolder(){let panel=NSOpenPanel();panel.canChooseDirectories=true;panel.canChooseFiles=false;panel.canCreateDirectories=true;panel.allowsMultipleSelection=false;panel.prompt="选择";panel.message="选择保存稿件的文件夹";panel.beginSheetModal(for:window){response in guard response == .OK,let url=panel.url,let data=try? JSONSerialization.data(withJSONObject:[url.path]),let json=String(data:data,encoding:.utf8) else{return};self.web.evaluateJavaScript("window.folderChosen&&window.folderChosen(\(json)[0])",completionHandler:nil)}}
 func windowDidExitFullScreen(_ notification:Notification){web.evaluateJavaScript("window.leaveFocus&&window.leaveFocus()",completionHandler:nil)}
 // <input type=file> in the page (choosing decal images).
 func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping ([URL]?)->Void){
  let p=NSOpenPanel();p.allowsMultipleSelection=false;p.canChooseDirectories=false;p.allowedContentTypes=[.image];p.message="选择一张图片作为贴画"
  p.beginSheetModal(for:window){r in completionHandler(r == .OK ? p.urls : nil)}
 }
 // Only folders inside Writer's own Application Support directory can be opened this way.
 func openFolder(_ path:String){
  let base=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Writer").standardizedFileURL.path
  let url=URL(fileURLWithPath:path).standardizedFileURL
  guard url.path.hasPrefix(base+"/") else{return}
  try? FileManager.default.createDirectory(at:url,withIntermediateDirectories:true)
  NSWorkspace.shared.open(url)
 }
 @objc func toggleRecording(){
  if recorder.isRecording{recordItem.isEnabled=false;recorder.stop{url,error in self.recordingEnded(url:url,error:error)};return}
  recordItem.isEnabled=false
  recorder.start(window:window){error in
   self.recordItem.isEnabled=true
   if let error{self.recordingFailed(error);return}
   self.recordItem.title="停止录屏";self.hud.show(near:self.window,since:self.recorder.startedAt ?? Date());self.js("window.recordState&&window.recordState(true)")
  }
 }
 func recordingEnded(url:URL?,error:Error?){
  hud.hide();recordItem.title="开始录屏";recordItem.isEnabled=true;js("window.recordState&&window.recordState(false)")
  if let url{NSWorkspace.shared.activateFileViewerSelecting([url]);note("录屏已保存："+url.lastPathComponent)}else if let error{note("录屏没有保存："+error.localizedDescription)}
 }
 func recordingFailed(_ error:Error){
  let a=NSAlert();a.messageText="无法开始录屏"
  a.informativeText="请在“系统设置 › 隐私与安全性 › 录屏与系统录音”里允许 Writer，然后重新打开 Writer 再试。\n\n（"+error.localizedDescription+"）"
  a.addButton(withTitle:"打开系统设置");a.addButton(withTitle:"取消")
  if a.runModal() == .alertFirstButtonReturn,let u=URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"){NSWorkspace.shared.open(u)}
 }
 func note(_ m:String){if let d=try? JSONSerialization.data(withJSONObject:[m]),let j=String(data:d,encoding:.utf8){js("window.exported&&window.exported(\(j)[0])")}}
 func js(_ s:String){web.evaluateJavaScript(s,completionHandler:nil)}
 func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool{true}
 func applicationWillTerminate(_ notification:Notification){if recorder.isRecording{let sem=DispatchSemaphore(value:0);recorder.stop{_,_ in sem.signal()};_=sem.wait(timeout:.now()+3)};process?.terminate()}
}
@main struct Main{static let delegate=App();static func main(){let app=NSApplication.shared;app.delegate=delegate;app.setActivationPolicy(.regular);app.run()}}
