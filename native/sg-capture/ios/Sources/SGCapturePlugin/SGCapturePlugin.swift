import Foundation
import Capacitor
import AVFoundation
import UIKit

/// SpiralGrade native capture.
/// The web page keeps the screens; this plugin owns the camera: lens choice, focus and exposure
/// locks, torch level, full-resolution stills, and a small live frame for on-screen detection.
/// The preview is drawn under the (transparent) web view.
@objc(SGCapturePlugin)
public class SGCapturePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SGCapturePlugin"
    public let jsName = "SGCapture"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "lenses", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setFocus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setExposure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTorch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setZoom", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "frame", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "files", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    private let engine = SGCameraEngine()
    private var previewView: SGPreviewView?
    private var savedOpaque = true
    private var savedBackground: UIColor?
    private var savedScrollBackground: UIColor?

    // MARK: - Lenses

    @objc func lenses(_ call: CAPPluginCall) {
        call.resolve(["lenses": SGCameraEngine.describeLenses()])
    }

    // MARK: - Session

    @objc func start(_ call: CAPPluginCall) {
        let lens = call.getString("lens") ?? "wide"
        let preview = call.getBool("preview") ?? true
        AVCaptureDevice.requestAccess(for: .video) { granted in
            guard granted else { call.reject("Camera access denied", "denied"); return }
            self.engine.start(lens: lens) { result in
                switch result {
                case .failure(let error): call.reject(error.localizedDescription, "start")
                case .success(let info):
                    DispatchQueue.main.async {
                        if preview { self.showPreview() }
                        call.resolve(info)
                    }
                }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        engine.stop {
            DispatchQueue.main.async {
                self.hidePreview()
                call.resolve()
            }
        }
    }

    private func showPreview() {
        guard let webView = self.webView else { return }
        if previewView == nil {
            savedOpaque = webView.isOpaque
            savedBackground = webView.backgroundColor
            savedScrollBackground = webView.scrollView.backgroundColor
            let view = SGPreviewView(frame: webView.bounds)
            view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.backgroundColor = .black
            view.previewLayer.videoGravity = .resizeAspect
            if let parent = webView.superview {
                view.frame = webView.frame
                parent.insertSubview(view, belowSubview: webView)
            } else {
                webView.insertSubview(view, at: 0)
            }
            previewView = view
        }
        previewView?.previewLayer.session = engine.session
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
    }

    private func hidePreview() {
        previewView?.previewLayer.session = nil
        previewView?.removeFromSuperview()
        previewView = nil
        guard let webView = self.webView else { return }
        webView.isOpaque = savedOpaque
        webView.backgroundColor = savedBackground
        webView.scrollView.backgroundColor = savedScrollBackground
    }

    // MARK: - Controls

    @objc func setFocus(_ call: CAPPluginCall) {
        let mode = call.getString("mode") ?? "auto"
        let position = call.getFloat("lensPosition")
        var point: CGPoint?
        if let x = call.getDouble("x"), let y = call.getDouble("y") { point = CGPoint(x: x, y: y) }
        engine.setFocus(mode: mode, lensPosition: position, point: point) { result in
            self.finish(call, result)
        }
    }

    @objc func setExposure(_ call: CAPPluginCall) {
        let mode = call.getString("mode") ?? "auto"
        let bias = call.getFloat("bias")
        engine.setExposure(mode: mode, bias: bias) { result in self.finish(call, result) }
    }

    @objc func setTorch(_ call: CAPPluginCall) {
        let level = call.getFloat("level") ?? 0
        engine.setTorch(level: level) { result in self.finish(call, result) }
    }

    @objc func setZoom(_ call: CAPPluginCall) {
        let factor = call.getDouble("factor") ?? 1
        engine.setZoom(factor: CGFloat(factor)) { result in self.finish(call, result) }
    }

    @objc func state(_ call: CAPPluginCall) {
        engine.state { result in self.finish(call, result) }
    }

    private func finish(_ call: CAPPluginCall, _ result: Result<[String: Any], Error>) {
        switch result {
        case .success(let data): call.resolve(data)
        case .failure(let error): call.reject(error.localizedDescription)
        }
    }

    // MARK: - Stills and frames

    @objc func capture(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? "photo"
        let maxResolution = call.getBool("maxResolution") ?? true
        let priority = call.getString("priority") ?? "quality"
        let format = call.getString("format") ?? "jpeg"
        engine.capture(name: name, maxResolution: maxResolution, priority: priority, format: format) { result in
            switch result {
            case .failure(let error): call.reject(error.localizedDescription, "capture")
            case .success(var info):
                if let path = info["path"] as? String,
                   let portable = self.bridge?.portablePath(fromLocalURL: URL(fileURLWithPath: path)) {
                    info["webPath"] = portable.absoluteString
                }
                call.resolve(info)
            }
        }
    }

    @objc func frame(_ call: CAPPluginCall) {
        let maxSide = call.getInt("maxSide") ?? 960
        let quality = call.getDouble("quality") ?? 0.7
        engine.frame(maxSide: maxSide, quality: CGFloat(quality)) { result in self.finish(call, result) }
    }

    // MARK: - Files

    @objc func files(_ call: CAPPluginCall) {
        let folder = SGCameraEngine.folder()
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        var list: [[String: Any]] = []
        for name in names.sorted() {
            let url = folder.appendingPathComponent(name)
            let size = ((try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? NSNumber)?.intValue ?? 0
            var entry: [String: Any] = ["name": name, "path": url.path, "bytes": size]
            if let portable = self.bridge?.portablePath(fromLocalURL: url) { entry["webPath"] = portable.absoluteString }
            list.append(entry)
        }
        call.resolve(["files": list])
    }

    @objc func share(_ call: CAPPluginCall) {
        let folder = SGCameraEngine.folder()
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        let urls = names.sorted().map { folder.appendingPathComponent($0) }
        guard !urls.isEmpty else { call.reject("Nothing to share", "empty"); return }
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController else { call.reject("No screen"); return }
            let sheet = UIActivityViewController(activityItems: urls, applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = controller.view
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                call.resolve(["shared": completed, "count": urls.count])
            }
            controller.present(sheet, animated: true)
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        let folder = SGCameraEngine.folder()
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        for name in names { try? FileManager.default.removeItem(at: folder.appendingPathComponent(name)) }
        call.resolve(["removed": names.count])
    }
}

/// A view whose backing layer is the camera preview.
final class SGPreviewView: UIView {
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    var previewLayer: AVCaptureVideoPreviewLayer {
        // swiftlint:disable:next force_cast
        return layer as! AVCaptureVideoPreviewLayer
    }
}

enum SGCaptureError: LocalizedError {
    case message(String)
    var errorDescription: String? {
        switch self { case .message(let text): return text }
    }
}

/// Owns the AVCaptureSession. Everything runs on one serial queue.
final class SGCameraEngine: NSObject, AVCapturePhotoCaptureDelegate, AVCaptureVideoDataOutputSampleBufferDelegate {
    let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "com.spiralgrade.capture.session")
    private let frameQueue = DispatchQueue(label: "com.spiralgrade.capture.frames")
    private let photoOutput = AVCapturePhotoOutput()
    private let videoOutput = AVCaptureVideoDataOutput()
    private var device: AVCaptureDevice?
    private var lensName = ""
    private var pending: [Int64: (name: String, format: String, done: (Result<[String: Any], Error>) -> Void)] = [:]
    private let frameLock = NSLock()
    private var lastFrame: CVPixelBuffer?
    private let context = CIContext(options: [.useSoftwareRenderer: false])

    // MARK: Lenses

    static let lensTypes: [(String, AVCaptureDevice.DeviceType)] = [
        ("wide", .builtInWideAngleCamera),
        ("ultrawide", .builtInUltraWideCamera),
        ("tele", .builtInTelephotoCamera)
    ]

    static func device(for lens: String) -> AVCaptureDevice? {
        guard let type = lensTypes.first(where: { $0.0 == lens })?.1 else { return nil }
        return AVCaptureDevice.default(type, for: .video, position: .back)
    }

    static func describeLenses() -> [[String: Any]] {
        var list: [[String: Any]] = []
        for (name, _) in lensTypes {
            guard let device = device(for: name) else { continue }
            var best = CMVideoDimensions(width: 0, height: 0)
            for format in device.formats {
                for size in format.supportedMaxPhotoDimensions where Int(size.width) * Int(size.height) > Int(best.width) * Int(best.height) {
                    best = size
                }
            }
            list.append([
                "lens": name,
                "name": device.localizedName,
                "minFocusDistanceMm": device.minimumFocusDistance,
                "maxPhotoWidth": Int(best.width),
                "maxPhotoHeight": Int(best.height),
                "hasTorch": device.hasTorch,
                "canLockFocus": device.isLockingFocusWithCustomLensPositionSupported
            ])
        }
        return list
    }

    static func folder() -> URL {
        let base = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let folder = base.appendingPathComponent("captures", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder
    }

    // MARK: Session

    func start(lens: String, done: @escaping (Result<[String: Any], Error>) -> Void) {
        queue.async {
            guard let device = SGCameraEngine.device(for: lens) else {
                done(.failure(SGCaptureError.message("Lens not available: \(lens)"))); return
            }
            do {
                self.session.beginConfiguration()
                self.session.sessionPreset = .photo
                for input in self.session.inputs { self.session.removeInput(input) }
                let input = try AVCaptureDeviceInput(device: device)
                guard self.session.canAddInput(input) else { throw SGCaptureError.message("Cannot use this lens") }
                self.session.addInput(input)
                if !self.session.outputs.contains(self.photoOutput) {
                    guard self.session.canAddOutput(self.photoOutput) else { throw SGCaptureError.message("No photo output") }
                    self.session.addOutput(self.photoOutput)
                }
                if !self.session.outputs.contains(self.videoOutput) {
                    self.videoOutput.alwaysDiscardsLateVideoFrames = true
                    self.videoOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
                    self.videoOutput.setSampleBufferDelegate(self, queue: self.frameQueue)
                    if self.session.canAddOutput(self.videoOutput) { self.session.addOutput(self.videoOutput) }
                }
                self.photoOutput.maxPhotoQualityPrioritization = .quality
                // Largest still this lens can deliver in the active format (48 MP on the main lens when the phone allows it).
                var best = CMVideoDimensions(width: 0, height: 0)
                for size in device.activeFormat.supportedMaxPhotoDimensions where Int(size.width) * Int(size.height) > Int(best.width) * Int(best.height) {
                    best = size
                }
                if best.width > 0 { self.photoOutput.maxPhotoDimensions = best }
                self.session.commitConfiguration()
                self.device = device
                self.lensName = lens
                try device.lockForConfiguration()
                if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
                if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
                if device.isAutoFocusRangeRestrictionSupported { device.autoFocusRangeRestriction = .near }
                device.unlockForConfiguration()
                if !self.session.isRunning { self.session.startRunning() }
                done(.success(self.describe()))
            } catch {
                self.session.commitConfiguration()
                done(.failure(error))
            }
        }
    }

    func stop(done: @escaping () -> Void) {
        queue.async {
            if let device = self.device, device.hasTorch, device.torchMode != .off, (try? device.lockForConfiguration()) != nil {
                device.torchMode = .off
                device.unlockForConfiguration()
            }
            if self.session.isRunning { self.session.stopRunning() }
            self.frameLock.lock(); self.lastFrame = nil; self.frameLock.unlock()
            done()
        }
    }

    private func describe() -> [String: Any] {
        guard let device = self.device else { return ["running": false] }
        let dims = photoOutput.maxPhotoDimensions
        return [
            "running": session.isRunning,
            "lens": lensName,
            "name": device.localizedName,
            "photoWidth": Int(dims.width),
            "photoHeight": Int(dims.height),
            "minFocusDistanceMm": device.minimumFocusDistance,
            "lensPosition": device.lensPosition,
            "focusMode": device.focusMode == .locked ? "locked" : "auto",
            "exposureMode": device.exposureMode == .locked ? "locked" : "auto",
            "iso": device.iso,
            "exposureSeconds": CMTimeGetSeconds(device.exposureDuration),
            "exposureBias": device.exposureTargetBias,
            "zoom": Double(device.videoZoomFactor),
            "maxZoom": Double(device.activeFormat.videoMaxZoomFactor),
            "torchLevel": device.hasTorch && device.torchMode == .on ? device.torchLevel : 0,
            "hasTorch": device.hasTorch
        ]
    }

    func state(done: @escaping (Result<[String: Any], Error>) -> Void) {
        queue.async { done(.success(self.describe())) }
    }

    private func configure(_ done: @escaping (Result<[String: Any], Error>) -> Void, _ change: @escaping (AVCaptureDevice) throws -> Void) {
        queue.async {
            guard let device = self.device else { done(.failure(SGCaptureError.message("Camera not started"))); return }
            do {
                try device.lockForConfiguration()
                defer { device.unlockForConfiguration() }
                try change(device)
                done(.success(self.describe()))
            } catch {
                done(.failure(error))
            }
        }
    }

    func setFocus(mode: String, lensPosition: Float?, point: CGPoint?, done: @escaping (Result<[String: Any], Error>) -> Void) {
        configure(done) { device in
            if let point = point, device.isFocusPointOfInterestSupported { device.focusPointOfInterest = point }
            if mode == "locked" {
                if let position = lensPosition, device.isLockingFocusWithCustomLensPositionSupported {
                    device.setFocusModeLocked(lensPosition: max(0, min(1, position)), completionHandler: nil)
                } else if device.isFocusModeSupported(.locked) {
                    device.focusMode = .locked
                }
            } else if mode == "once", device.isFocusModeSupported(.autoFocus) {
                device.focusMode = .autoFocus
            } else if device.isFocusModeSupported(.continuousAutoFocus) {
                device.focusMode = .continuousAutoFocus
            }
        }
    }

    func setExposure(mode: String, bias: Float?, done: @escaping (Result<[String: Any], Error>) -> Void) {
        configure(done) { device in
            if mode == "locked", device.isExposureModeSupported(.locked) {
                device.exposureMode = .locked
            } else if device.isExposureModeSupported(.continuousAutoExposure) {
                device.exposureMode = .continuousAutoExposure
            }
            if let bias = bias {
                let value = max(device.minExposureTargetBias, min(device.maxExposureTargetBias, bias))
                device.setExposureTargetBias(value, completionHandler: nil)
            }
        }
    }

    func setTorch(level: Float, done: @escaping (Result<[String: Any], Error>) -> Void) {
        configure(done) { device in
            guard device.hasTorch else { throw SGCaptureError.message("This lens has no torch") }
            if level <= 0 {
                device.torchMode = .off
            } else {
                try device.setTorchModeOn(level: min(level, AVCaptureDevice.maxAvailableTorchLevel))
            }
        }
    }

    func setZoom(factor: CGFloat, done: @escaping (Result<[String: Any], Error>) -> Void) {
        configure(done) { device in
            device.videoZoomFactor = max(1, min(factor, device.activeFormat.videoMaxZoomFactor))
        }
    }

    // MARK: Stills

    func capture(name: String, maxResolution: Bool, priority: String, format: String, done: @escaping (Result<[String: Any], Error>) -> Void) {
        queue.async {
            guard self.session.isRunning, self.device != nil else {
                done(.failure(SGCaptureError.message("Camera not started"))); return
            }
            let useHEVC = format == "heic" && self.photoOutput.availablePhotoCodecTypes.contains(.hevc)
            let settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: useHEVC ? AVVideoCodecType.hevc : AVVideoCodecType.jpeg])
            settings.flashMode = .off
            if maxResolution { settings.maxPhotoDimensions = self.photoOutput.maxPhotoDimensions }
            switch priority {
            case "speed": settings.photoQualityPrioritization = .speed
            case "balanced": settings.photoQualityPrioritization = .balanced
            default: settings.photoQualityPrioritization = .quality
            }
            self.pending[settings.uniqueID] = (name, useHEVC ? "heic" : "jpg", done)
            self.photoOutput.capturePhoto(with: settings, delegate: self)
        }
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        queue.async {
            guard let entry = self.pending.removeValue(forKey: photo.resolvedSettings.uniqueID) else { return }
            if let error = error { entry.done(.failure(error)); return }
            guard let data = photo.fileDataRepresentation() else {
                entry.done(.failure(SGCaptureError.message("Empty photo"))); return
            }
            let safe = entry.name.replacingOccurrences(of: "[^A-Za-z0-9_-]", with: "-", options: .regularExpression)
            let stamp = Int(Date().timeIntervalSince1970 * 1000)
            let url = SGCameraEngine.folder().appendingPathComponent("\(safe)-\(stamp).\(entry.format)")
            do {
                try data.write(to: url, options: .atomic)
            } catch {
                entry.done(.failure(error)); return
            }
            let dims = photo.resolvedSettings.photoDimensions
            var info: [String: Any] = [
                "path": url.path,
                "name": url.lastPathComponent,
                "bytes": data.count,
                "width": Int(dims.width),
                "height": Int(dims.height),
                "lens": self.lensName
            ]
            if let device = self.device {
                info["lensPosition"] = device.lensPosition
                info["iso"] = device.iso
                info["exposureSeconds"] = CMTimeGetSeconds(device.exposureDuration)
                info["zoom"] = Double(device.videoZoomFactor)
                info["torchLevel"] = device.hasTorch && device.torchMode == .on ? device.torchLevel : 0
                info["focusMode"] = device.focusMode == .locked ? "locked" : "auto"
            }
            entry.done(.success(info))
        }
    }

    // MARK: Live frames

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        frameLock.lock(); lastFrame = buffer; frameLock.unlock()
    }

    func frame(maxSide: Int, quality: CGFloat, done: @escaping (Result<[String: Any], Error>) -> Void) {
        frameQueue.async {
            self.frameLock.lock(); let buffer = self.lastFrame; self.frameLock.unlock()
            guard let buffer = buffer else { done(.failure(SGCaptureError.message("No frame yet"))); return }
            // Sensor frames arrive in landscape; turn them upright for the portrait screen.
            var image = CIImage(cvPixelBuffer: buffer).oriented(.right)
            let longest = max(image.extent.width, image.extent.height)
            let scale = min(1, CGFloat(maxSide) / longest)
            if scale < 1 { image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale)) }
            let options: [CIImageRepresentationOption: Any] = [
                CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): quality
            ]
            guard let space = CGColorSpace(name: CGColorSpace.sRGB),
                  let data = self.context.jpegRepresentation(of: image, colorSpace: space, options: options) else {
                done(.failure(SGCaptureError.message("Frame not encoded"))); return
            }
            done(.success([
                "jpeg": data.base64EncodedString(),
                "width": Int(image.extent.width),
                "height": Int(image.extent.height)
            ]))
        }
    }
}
