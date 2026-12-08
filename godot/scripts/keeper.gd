extends Node3D

## Simple procedural goalkeeper used by the starter prototype.
## Replace this node with an animated rigged character when art is ready.

const HOME_POSITION := Vector3(0.0, 0.0, 0.35)

var idle_enabled := true
var dive_tween: Tween
var _idle_time := 0.0


func _ready() -> void:
	_build_body()
	reset()


func _process(delta: float) -> void:
	if not idle_enabled:
		return
	_idle_time += delta
	position.x = sin(_idle_time * 2.4) * 0.12
	position.y = 0.0
	rotation.z = sin(_idle_time * 1.7) * 0.025


func reset() -> void:
	if dive_tween != null and dive_tween.is_valid():
		dive_tween.kill()
	idle_enabled = true
	_idle_time = 0.0
	position = HOME_POSITION
	rotation = Vector3.ZERO


func start_dive(target_world: Vector3, duration: float) -> void:
	idle_enabled = false
	if dive_tween != null and dive_tween.is_valid():
		dive_tween.kill()

	var direction := signf(target_world.x)
	var end_position := Vector3(
		clampf(target_world.x, -3.25, 3.25),
		clampf(target_world.y - 0.72, 0.16, 1.15),
		HOME_POSITION.z
	)

	dive_tween = create_tween().set_parallel(true)
	dive_tween.tween_property(self, "position", end_position, duration) \
		.set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	dive_tween.tween_property(self, "rotation:z", -direction * 1.12, duration) \
		.set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	dive_tween.tween_property(self, "rotation:x", 0.18, duration) \
		.set_trans(Tween.TRANS_SINE)


func _build_body() -> void:
	var kit := _material(Color("#c9f04b"), 0.72)
	var shorts := _material(Color("#14171c"), 0.82)
	var skin := _material(Color("#d9a066"), 0.78)
	var gloves := _material(Color("#f2efe6"), 0.55)
	var boots := _material(Color("#20242b"), 0.7)

	_add_capsule(Vector3(0.0, 1.18, 0.0), 0.29, 0.92, kit)
	_add_sphere(Vector3(0.0, 1.83, 0.0), 0.2, skin)
	_add_box(Vector3(0.0, 0.78, 0.0), Vector3(0.58, 0.3, 0.34), shorts)

	var left_arm := _add_cylinder(Vector3(-0.4, 1.25, 0.0), 0.075, 0.7, kit)
	left_arm.rotation.z = -0.42
	var right_arm := _add_cylinder(Vector3(0.4, 1.25, 0.0), 0.075, 0.7, kit)
	right_arm.rotation.z = 0.42
	_add_sphere(Vector3(-0.55, 0.96, 0.0), 0.12, gloves)
	_add_sphere(Vector3(0.55, 0.96, 0.0), 0.12, gloves)

	_add_cylinder(Vector3(-0.16, 0.38, 0.0), 0.09, 0.66, shorts)
	_add_cylinder(Vector3(0.16, 0.38, 0.0), 0.09, 0.66, shorts)
	_add_box(Vector3(-0.16, 0.07, 0.08), Vector3(0.2, 0.14, 0.34), boots)
	_add_box(Vector3(0.16, 0.07, 0.08), Vector3(0.2, 0.14, 0.34), boots)


func _material(color: Color, roughness: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = roughness
	return material


func _add_capsule(at: Vector3, radius: float, height: float, material: Material) -> MeshInstance3D:
	var mesh := CapsuleMesh.new()
	mesh.radius = radius
	mesh.height = height
	mesh.radial_segments = 16
	mesh.rings = 4
	return _add_mesh(mesh, at, material)


func _add_sphere(at: Vector3, radius: float, material: Material) -> MeshInstance3D:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 20
	mesh.rings = 10
	return _add_mesh(mesh, at, material)


func _add_cylinder(at: Vector3, radius: float, height: float, material: Material) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 16
	return _add_mesh(mesh, at, material)


func _add_box(at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return _add_mesh(mesh, at, material)


func _add_mesh(mesh: Mesh, at: Vector3, material: Material) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.mesh = mesh
	instance.material_override = material
	instance.position = at
	add_child(instance)
	return instance
